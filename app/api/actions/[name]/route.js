import {mutate,readJson} from '../../../../src/server/http.mjs';
import {runAction} from '../../../../src/server/actions.mjs';
export async function POST(req,{params}){
 const {name}=await params;
 return mutate(req,'action:'+name.replace(/[^\w.]/g,'').slice(0,60),async({auth,token,deps})=>({ok:true,...(await runAction(auth,token,name,await readJson(req),deps))}));
}
