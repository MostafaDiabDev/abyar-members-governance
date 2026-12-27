import {NextResponse} from 'next/server';
import {runtime,cookieNames} from './runtime.mjs';
import {AppError,toAppError,publicError} from './errors.mjs';
import {log} from './log.mjs';
export const json=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
// The client address is trusted only behind a known number of proxies; otherwise per-IP limits belong to the ingress.
export function clientIp(headers,hops){
 if(!hops)return null;
 const chain=(headers.get('x-forwarded-for')||'').split(',').map(x=>x.trim()).filter(Boolean);
 const ip=chain.at(-hops);return ip&&/^[0-9a-f.:]{3,45}$/i.test(ip)?ip:null;
}
export async function readBounded(req,max){
 if(Number(req.headers.get('content-length')||0)>max)throw new AppError('too_large',413);
 const reader=req.body?.getReader();if(!reader)return Buffer.alloc(0);
 const chunks=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw new AppError('too_large',413);}chunks.push(value);}
 return Buffer.concat(chunks);
}
export async function readJson(req,max=65536){
 if(!req.headers.get('content-type')?.startsWith('application/json'))throw new AppError('forbidden',403);
 let body;try{body=JSON.parse((await readBounded(req,max)).toString('utf8'));}catch(e){if(e instanceof AppError)throw e;throw new AppError('invalid_input',400);}
 if(!body||typeof body!=='object'||Array.isArray(body))throw new AppError('invalid_input',400);
 return body;
}
// One wrapper for every mutation: same-origin check, session lookup, stable errors, no internal detail in responses.
export async function mutate(req,event,fn){
 try{
  const rt=runtime();
  if(req.headers.get('origin')!==rt.cfg.origin)throw new AppError('forbidden',403);
  const token=req.cookies.get(cookieNames(rt.cfg.secure).session)?.value;
  const res=await fn({...rt,token});return res instanceof Response?res:json(res??{ok:true});
 }catch(e){return failure(e,event);}
}
export function failure(e,event){
 const known=toAppError(e);
 if(known){if([401,403].includes(known.status))log('access.denied',{event,reason:known.code});return json(publicError(known),known.status);}
 log('error',{event,kind:e?.code||e?.constructor?.name});
 return json(publicError(new AppError('unavailable')),503);
}
