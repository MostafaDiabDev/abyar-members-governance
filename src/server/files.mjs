import {createHash} from 'node:crypto';
import {AppError} from './errors.mjs';
import {authorized} from './actions.mjs';
import {shape,v} from './validate.mjs';
import {one,need,audit} from './modules/common.mjs';
export const MAX_FILE=15*1024*1024;
const OOXML={'word/':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','xl/':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
// Type is decided from content; the browser-supplied type and extension are ignored.
export function sniff(b){
 const s=b.subarray(0,8).toString('latin1');
 if(s.startsWith('%PDF-'))return ['application/pdf','pdf'];
 if(s==='\x89PNG\r\n\x1a\n')return ['image/png','png'];
 if(b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return ['image/jpeg','jpg'];
 if(s.startsWith('PK\x03\x04')&&b.includes('[Content_Types].xml')&&!b.includes('vbaProject.bin'))for(const [dir,mime] of Object.entries(OOXML))if(b.includes(dir))return [mime,dir==='xl/'?'xlsx':'docx'];
 return null;
}
export const cleanName=(name,ext)=>(String(name||'').normalize('NFC').replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N} _()-]/gu,'').trim().slice(0,100)||'document')+'.'+ext;
const inputs={
 document:shape({purpose:v.oneOf(['document']),title:v.text(3,200),category:v.oneOf(['governance','policy','report','certificate','statement','other']),scope:v.oneOf(['all','board','private']),ownerId:v.opt(v.id)}),
 version:shape({purpose:v.oneOf(['version']),documentId:v.id}),
 minutes:shape({purpose:v.oneOf(['minutes']),meetingId:v.id,changeNote:v.opt(v.text(0,500))})
};
export async function uploadDocument(auth,token,data,filename,fields,{storage,scanner,log=()=>{}}){
 // Authorize before spending work on the content, then again inside the writing transaction.
 await authorized(auth,token,{role:'admin'},async()=>{});
 if(!storage)throw new AppError('storage_unconfigured',503);
 const parse=Object.hasOwn(inputs,fields?.purpose)?inputs[fields.purpose]:null;if(!parse)throw new AppError('invalid_input',400);const i=parse(fields);
 if(i.purpose==='document'&&(i.scope==='private')!==!!i.ownerId)throw new AppError('invalid_input',400,{fields:{ownerId:'حدد العضو للمستند الخاص فقط'}});
 if(!data?.length)throw new AppError('file_missing',400);if(data.length>MAX_FILE)throw new AppError('too_large',413);
 const type=sniff(data);if(!type)throw new AppError('file_type',415);
 const scan=await scanner.scan(data);if(scan==='infected'){log('file.infected',{bytes:data.length});throw new AppError('infected',422);}
 const key=await storage.put(data);
 try{
  return await authorized(auth,token,{role:'admin'},async(c,member)=>{
   let documentId=i.documentId,minuteId;
   if(i.purpose==='version'){const d=await need(c,"SELECT id,category FROM documents WHERE id=$1 AND status<>'archived' FOR NO KEY UPDATE",[documentId]);if(d.category==='minutes')throw new AppError('conflict');}
   if(i.purpose==='minutes'){
    const m=await need(c,"SELECT id,title,audience FROM meetings WHERE id=$1 AND status='held'",[i.meetingId]);
    const known=await one(c,'SELECT mi.id,dv.document_id FROM minutes mi JOIN minute_versions mv ON mv.minute_id=mi.id JOIN document_versions dv ON dv.id=mv.document_version_id WHERE mi.meeting_id=$1 LIMIT 1',[m.id]);
    if(known){minuteId=known.id;documentId=known.document_id;}
    else{minuteId=(await one(c,'INSERT INTO minutes(meeting_id) VALUES($1) RETURNING id',[m.id])).id;documentId=(await one(c,"INSERT INTO documents(title,scope,category,created_by) VALUES($1,$2,'minutes',$3) RETURNING id",['محضر: '+m.title,m.audience,member.id])).id;}
   }
   if(i.purpose==='document')documentId=(await one(c,'INSERT INTO documents(title,scope,owner_id,category,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id',[i.title,i.scope,i.ownerId,i.category,member.id])).id;
   const n=(await one(c,'SELECT coalesce(max(version),0)+1 AS n FROM document_versions WHERE document_id=$1',[documentId])).n;
   const ver=await one(c,'INSERT INTO document_versions(document_id,version,storage_key,sha256,mime,bytes,filename,created_by,scan_status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[documentId,n,key,createHash('sha256').update(data).digest('hex'),type[0],data.length,cleanName(filename,type[1]),member.id,scan]);
   if(minuteId)await c.query('INSERT INTO minute_versions(minute_id,version,document_version_id,change_note,created_by) VALUES($1,$2,$3,$4,$5)',[minuteId,n,ver.id,i.changeNote,member.id]);
   await audit(c,member,'document.uploaded','document_version',ver.id,{document:documentId,version:n,scan});
   return {id:documentId,versionId:ver.id,version:n,scan};
  });
 }catch(e){
  // A lost COMMIT response is ambiguous. Never delete bytes until a fresh authorized transaction proves no reference.
  try{
   const referenced=await authorized(auth,token,{role:'admin'},async c=>!!await one(c,'SELECT id FROM document_versions WHERE storage_key=$1',[key]));
   if(!referenced)await storage.remove(key);
  }catch{log('file.cleanup_deferred');}
  throw e;
 }
}
export async function rescan(auth,token,versionId,{storage,scanner}){
 const id=shape({id:v.id})({id:versionId}).id;if(!storage)throw new AppError('storage_unconfigured',503);
 const f=await authorized(auth,token,{role:'admin'},c=>need(c,"SELECT storage_key FROM document_versions WHERE id=$1 AND scan_status='pending'",[id]));
 const scan=await scanner.scan(await storage.get(f.storage_key));if(scan==='pending')throw new AppError('scanner_unavailable',503);
 await authorized(auth,token,{role:'admin'},async(c,member)=>{await c.query("UPDATE document_versions SET scan_status=$2 WHERE id=$1 AND scan_status='pending'",[id,scan]);await audit(c,member,'document.scanned','document_version',id,{scan});});
 return {scan};
}
// RLS decides visibility; unscanned or infected content is never served to anyone.
export async function downloadDocument(auth,token,versionId,{storage}){
 const id=shape({id:v.id})({id:versionId}).id;if(!storage)throw new AppError('storage_unconfigured',503);
 const f=await authorized(auth,token,{role:'member'},async(c,member)=>{
  const r=await need(c,"SELECT v.id,v.storage_key,v.sha256,v.mime,v.filename,d.scope,d.owner_id FROM document_versions v JOIN documents d ON d.id=v.document_id WHERE v.id=$1 AND v.scan_status='clean'",[id]);
  await audit(c,member,'document.downloaded','document_version',r.id,{scope:r.scope});return r;
 });
 const data=await storage.get(f.storage_key);if(createHash('sha256').update(data).digest('hex')!==f.sha256)throw Error('integrity');
 return {data,mime:f.mime,filename:f.filename};
}
