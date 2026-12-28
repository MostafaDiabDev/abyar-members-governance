import {database} from '../../../src/server/db.mjs';
import {requireHostingStage,requireRoleURL,verifyHostingRole} from '../../../src/server/hosting.mjs';
import {config} from '../../../src/server/config.mjs';
export const dynamic='force-dynamic';
// Liveness by default; ?ready=1 also checks database reachability. Reveals no version or configuration.
export async function GET(req){
 if(!req.nextUrl.searchParams.has('ready'))return Response.json({ok:true});
 try{config();const {localTest}=requireHostingStage(),tls=process.env.NODE_ENV==='production'&&!localTest;requireRoleURL(process.env.DATABASE_URL,'abyar_app',{tls});await database().tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls}));return Response.json({ok:true});}catch{return Response.json({ok:false},{status:503});}
}
