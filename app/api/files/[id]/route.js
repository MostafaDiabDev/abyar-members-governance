import {runtime,cookieNames} from '../../../../src/server/runtime.mjs';
import {failure} from '../../../../src/server/http.mjs';
import {downloadDocument} from '../../../../src/server/files.mjs';
export async function GET(req,{params}){
 try{
  const {cfg,auth,deps}=runtime(),{id}=await params,f=await downloadDocument(auth,req.cookies.get(cookieNames(cfg.secure).session)?.value,id,deps);
  return new Response(f.data,{headers:{'Content-Type':f.mime,'Content-Disposition':"attachment; filename=\"document\"; filename*=UTF-8''"+encodeURIComponent(f.filename).replace(/[()']/g,c=>'%'+c.charCodeAt(0).toString(16)),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }catch(e){return failure(e,'files.download');}
}
