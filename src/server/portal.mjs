import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {runtime,cookieNames} from './runtime.mjs';
export async function portalSession(){
 let result=null;
 try{const {auth,cfg}=runtime();const token=(await cookies()).get(cookieNames(cfg.secure).session)?.value;const member=await auth.member(token);if(member)result={auth,token,member};}catch{}
 if(!result)redirect('/login');
 return result;
}
