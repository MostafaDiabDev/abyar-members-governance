import {mkdir,open,readFile,unlink,link,rename,stat} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand,GetBucketVersioningCommand} from '@aws-sdk/client-s3';
import {seal,openEnvelope,asKeyring} from './keyring.mjs';

const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_OBJECT=15*1024*1024+256;
const valid=id=>{if(typeof id!=='string'||!ID.test(id))throw Error('bad storage key');return id;};
const missing=e=>e?.code==='ENOENT'||e?.name==='NoSuchKey'||(e?.name==='NotFound'&&e?.$metadata?.httpStatusCode===404);
const exists=e=>e?.code==='EEXIST'||e?.name==='PreconditionFailed'||e?.$metadata?.httpStatusCode===412;
const digest=b=>createHash('sha256').update(b).digest('hex');
const verify=(data,hash)=>{if(typeof hash!=='string'||digest(data)!==hash)throw Error('document integrity mismatch');};

function localObjects(dir){
 const root=path.resolve(dir),file=id=>path.join(root,valid(id).slice(0,2),id);
 return {
  async read(id){
   const target=file(id);if((await stat(target)).size>MAX_OBJECT)throw Error('encrypted object too large');
   return {raw:await readFile(target)};
  },
  async write(id,raw,{replace=false}={}){
   const target=file(id),tmp=target+'.'+randomUUID()+'.partial';await mkdir(path.dirname(target),{recursive:true,mode:0o700});
   const h=await open(tmp,'wx',0o600);
   try{try{await h.writeFile(raw);await h.sync();}finally{await h.close();}
    // New writes are atomic and no-overwrite. Offline rotation replaces ciphertext, never the logical object.
    if(replace)await rename(tmp,target);else await link(tmp,target);
   }finally{await unlink(tmp).catch(e=>{if(!missing(e))throw e;});}
  },
  async remove(id){await unlink(file(id)).catch(e=>{if(!missing(e))throw e;});}
 };
}

let cached;
function defaultS3(cfg){
 const options={region:cfg.region,endpoint:cfg.endpoint||undefined,forcePathStyle:!!cfg.forcePathStyle};
 const key=JSON.stringify(options);
 if(cached?.key!==key){cached?.client.destroy();cached={key,client:new S3Client(options)};}
 return cached.client;
}
async function boundedBody(response){
 if(Number(response.ContentLength)>MAX_OBJECT)throw Error('encrypted object too large');
 const chunks=[];let total=0;
 if(!response.Body?.[Symbol.asyncIterator])throw Error('object body missing');
 for await(const chunk of response.Body){
  const b=Buffer.from(chunk);total+=b.length;
  if(total>MAX_OBJECT)throw Error('encrypted object too large');
  chunks.push(b);
 }
 return Buffer.concat(chunks,total);
}
function s3Objects(cfg,client=defaultS3(cfg)){
 const key=id=>cfg.prefix+valid(id).slice(0,2)+'/'+id;
 const args=id=>({Bucket:cfg.bucket,Key:key(id)});
 const requireVersioning=async()=>{
  const r=await client.send(new GetBucketVersioningCommand({Bucket:cfg.bucket}));
  if(r.Status!=='Enabled')throw Error('private object storage versioning must be enabled');
 };
 return {
  async read(id){
   const response=await client.send(new GetObjectCommand(args(id)));
   return {raw:await boundedBody(response),etag:response.ETag};
  },
  async write(id,raw,{replace=false,etag}={}){
   await requireVersioning();
   if(replace&&!etag)throw Error('object version precondition missing');
   const r=await client.send(new PutObjectCommand({...args(id),Body:raw,ContentType:'application/octet-stream',
    ...(replace?{IfMatch:etag}:{IfNoneMatch:'*'})}));
   if(!r.VersionId||r.VersionId==='null')throw Error('object version missing after upload');
   return r.VersionId;
  },
  async remove(id,versionId){
   await requireVersioning();
   // Use the original write receipt, never infer the version from the current object.
   if(!versionId||versionId==='null')throw Error('refusing to delete without the original version receipt');
   await client.send(new DeleteObjectCommand({...args(id),VersionId:versionId}));
  }
 };
}

// The app uses only put/get/remove. Operational tools use copy/rotate on explicit IDs and hashes.
// Hybrid mode writes to S3, and reads from local only when S3 explicitly reports an absent object.
export function createStorage({dir,key,backend='local',s3},{client}={}){
 const ring=asKeyring(key);
 if(!['local','s3','hybrid'].includes(backend))throw Error('invalid storage backend');
 const local=['local','hybrid'].includes(backend)?localObjects(dir):null;
 const primary=backend==='local'?local:s3Objects(s3,client),receipts=new Map();
 const read=async id=>{
  let object,store=primary;
  try{object=await primary.read(id);}catch(e){if(backend!=='hybrid'||!missing(e))throw e;store=local;object=await local.read(id);}
  const opened=openEnvelope(object.raw,ring,'file',id,{legacy:true});
  return {...object,...opened,store};
 };
 const encrypted=(id,data)=>{
  if(!data?.length||data.length>15*1024*1024)throw Error('invalid document size');
  return seal(data,ring,'file',id);
 };
 return {
  async put(data){const id=randomUUID();receipts.set(id,await primary.write(id,encrypted(id,data)));return id;},
  async get(id){return (await read(valid(id))).data;},
  async remove(id){valid(id);if(!receipts.has(id))throw Error('refusing to delete without the original write receipt');await primary.remove(id,receipts.get(id));receipts.delete(id);},
  async copyFrom(source,id,sha256){
   valid(id);const data=await source.get(id);verify(data,sha256);
   try{await primary.write(id,encrypted(id,data));}catch(e){if(!exists(e))throw e;}
   const result=openEnvelope((await primary.read(id)).raw,ring,'file',id,{legacy:true});
   verify(result.data,sha256);
  },
  async rotate(id,sha256){
   const r=await read(valid(id));verify(r.data,sha256);
   if(r.version===1&&r.keyId===ring.active)return false;
   // Never delete the existing local copy when moving to object storage. Migrate first.
   if(r.store!==primary)throw Error('copy local object to primary storage before rotating');
   await primary.write(id,encrypted(id,r.data),{replace:true,etag:r.etag});
   verify((await read(id)).data,sha256);return true;
  },
  async verify(id,sha256){
   const r=await read(valid(id));verify(r.data,sha256);return {keyId:r.keyId,version:r.version};
  }
 };
}
