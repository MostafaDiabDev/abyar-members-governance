import {cookies} from 'next/headers';
import {redirect,notFound} from 'next/navigation';
import {runtime,cookieNames} from './runtime.mjs';
import {authorized} from './actions.mjs';
export async function portalSession(){
 let result=null;
 try{const {auth,cfg}=runtime();const token=(await cookies()).get(cookieNames(cfg.secure).session)?.value;const member=await auth.member(token);if(member)result={auth,token,member,cfg};}catch{}
 if(!result)redirect('/login');
 return result;
}
// Every page loads its data through this: live session + role check + RLS actor, in one transaction.
export async function load(role,fn){
 let r;
 try{const {auth,cfg}=runtime();const token=(await cookies()).get(cookieNames(cfg.secure).session)?.value;r=await authorized(auth,token,{role},async(c,member,m)=>({member,m,data:await fn(c,member,m)}));}
 catch(e){if(e.code==='unauthenticated')redirect('/login');if(['forbidden','not_found'].includes(e.code))notFound();throw e;}
 return r;
}
