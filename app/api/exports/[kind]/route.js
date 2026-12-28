import {mutate,readJson} from '../../../../src/server/http.mjs';
import {exportReport} from '../../../../src/server/exports.mjs';
export async function POST(req,{params}){
 return mutate(req,'exports',async({auth,token})=>{
  const r=await exportReport(auth,token,(await params).kind,(await readJson(req,1024)).id);
  return new Response(r.csv,{headers:{'Content-Type':r.contentType||'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${r.filename}"`,'Cache-Control':'private, no-store'}});
 });
}
