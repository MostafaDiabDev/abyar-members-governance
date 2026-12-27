import {NextResponse} from 'next/server';
import QRCode from 'qrcode';
import {runtime,cookieNames,cookieOpts} from '../../../../src/server/runtime.mjs';
export const dynamic='force-dynamic';
const json=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const invalid=()=>json({error:'تعذر إتمام العملية. تحقق من الرمز أو ابدأ تسجيل الدخول مجدداً.'},400);
export async function GET(req,{params}){
 try{
  const {action}=await params; if(action!=='status')return json({error:'Not found'},404);
  const {cfg,auth}=runtime(), names=cookieNames(cfg.secure);
  const member=await auth.member(req.cookies.get(names.session)?.value);
  if(member)return json({stage:'complete'});
  return json({stage:await auth.stage(req.cookies.get(names.flow)?.value)||'start'});
 }catch{return json({error:'الخدمة غير متاحة حالياً.'},503);}
}
export async function POST(req,{params}){
 try{
  const {cfg,auth}=runtime();
  if(req.headers.get('origin')!==cfg.origin||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Forbidden'},403);
  const bodyText=await req.text();if(bodyText.length>2048)return json({error:'Invalid request'},413);
  let body;try{body=JSON.parse(bodyText);}catch{return invalid();}
  if(!body||typeof body!=='object'||Array.isArray(body))return invalid();
  const {action}=await params,names=cookieNames(cfg.secure);
  const flow=req.cookies.get(names.flow)?.value,session=req.cookies.get(names.session)?.value;
  const set=(res,n,val,age)=>res.cookies.set(n,val,cookieOpts(cfg.secure,age));
  if(action==='start'){
   const r=await auth.begin(body.phone);if(!r.ok)return invalid();
   if(flow)await auth.cancelFlow(flow);
   const res=json({stage:'phone'});set(res,names.flow,r.token,600);return res;
  }
  if(action==='check'){
   const r=await auth.check(flow,body.code);if(!r)return invalid();
   const res=json({stage:r.stage});
   if(r.token){await auth.logout(session);set(res,names.flow,'',0);set(res,names.session,r.token,28800);}
   return res;
  }
  if(action==='logout'||action==='restart'){
   await auth.cancelFlow(flow); if(action==='logout')await auth.logout(session);
   const res=json({stage:'start'});set(res,names.flow,'',0);if(action==='logout')set(res,names.session,'',0);return res;
  }
  if(action==='enroll'){
   const r=await auth.enroll(session);if(!r)return invalid();
   return json({secret:r.secret,qr:await QRCode.toDataURL(r.uri,{margin:2,width:256})});
  }
  if(action==='confirm-enrollment'){
   const r=await auth.confirmEnrollment(session,body.code);if(!r)return invalid();
   const res=json({stage:'start'});set(res,names.session,'',0);set(res,names.flow,'',0);return res;
  }
  return json({error:'Not found'},404);
 }catch{return json({error:'الخدمة غير متاحة حالياً.'},503);}
}
