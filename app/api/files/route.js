import {mutate,readBounded} from '../../../src/server/http.mjs';
import {uploadDocument,rescan,MAX_FILE} from '../../../src/server/files.mjs';
import {AppError} from '../../../src/server/errors.mjs';
import {authorized} from '../../../src/server/actions.mjs';
// Bounded read first: the multipart parser never sees more than the allowed size.
export async function POST(req){
 return mutate(req,'files.upload',async({auth,token,deps})=>{
  await authorized(auth,token,{role:'admin'},async()=>{});
  const type=req.headers.get('content-type')||'';if(!type.startsWith('multipart/form-data'))throw new AppError('invalid_input',400);
  let form;try{form=await new Response(await readBounded(req,MAX_FILE+65536),{headers:{'content-type':type}}).formData();}catch(e){if(e instanceof AppError)throw e;throw new AppError('file_missing',400);}
  const fields=Object.fromEntries([...form.entries()].filter(([,x])=>typeof x==='string')),file=form.get('file');
  if(fields.purpose==='rescan')return rescan(auth,token,fields.id,deps);
  if(!file||typeof file==='string')throw new AppError('file_missing',400);
  return uploadDocument(auth,token,Buffer.from(await file.arrayBuffer()),file.name,fields,deps);
 });
}
