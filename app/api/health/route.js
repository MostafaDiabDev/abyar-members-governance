import {database} from '../../../src/server/db.mjs';
export const dynamic='force-dynamic';
// Liveness by default; ?ready=1 also checks database reachability. Reveals no version or configuration.
export async function GET(req){
 if(!req.nextUrl.searchParams.has('ready'))return Response.json({ok:true});
 try{await database().tx(c=>c.query('SELECT 1'));return Response.json({ok:true});}catch{return Response.json({ok:false},{status:503});}
}
