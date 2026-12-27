import {mutate,readBounded} from '../../../../src/server/http.mjs';
import {previewImport,templates} from '../../../../src/server/imports.mjs';
import {toCsv} from '../../../../src/server/sheets.mjs';
import {authorized} from '../../../../src/server/actions.mjs';
import {AppError} from '../../../../src/server/errors.mjs';
export async function POST(req,{params}){
 return mutate(req,'imports.preview',async({auth,token})=>{
  await authorized(auth,token,{role:'admin',fresh:true},async()=>{});
  if(!req.headers.get('content-type')?.startsWith('application/octet-stream'))throw new AppError('invalid_input',400);
  let name='';try{name=decodeURIComponent(req.headers.get('x-file-name')||'');}catch{}
  return previewImport(auth,token,(await params).kind,await readBounded(req,2*1024*1024),name);
 });
}
// Empty templates: column names only, no member data.
export async function GET(_req,{params}){
 const {kind}=await params;if(!Object.hasOwn(templates,kind))return new Response(null,{status:404});
 return new Response(toCsv([Object.values(templates[kind])]),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="abyar-${kind}-template.csv"`}});
}
