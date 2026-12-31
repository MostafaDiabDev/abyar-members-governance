import {NextResponse} from 'next/server';
import QRCode from 'qrcode';
import {clientIp,readBounded} from '../../../../src/server/http.mjs';
import {AppError} from '../../../../src/server/errors.mjs';
import {log} from '../../../../src/server/log.mjs';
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
  const stage=await auth.stage(req.cookies.get(names.flow)?.value)||'start';
  return json({stage,authMode:cfg.authMode,...(stage==='channel'?{channels:cfg.phoneChannels}:{})});
 }catch{return json({error:'الخدمة غير متاحة حالياً.'},503);}
}
export async function POST(req,{params}){
 try{
  const {cfg,auth}=runtime();
  if(req.headers.get('origin')!==cfg.origin||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Forbidden'},403);
  let bodyText;try{bodyText=(await readBounded(req,2048)).toString('utf8');}catch(e){if(e instanceof AppError)return json({error:'Invalid request'},413);throw e;}
  let body;try{body=JSON.parse(bodyText);}catch{return invalid();}
  if(!body||typeof body!=='object'||Array.isArray(body))return invalid();
  const {action}=await params,names=cookieNames(cfg.secure);
  const flow=req.cookies.get(names.flow)?.value,session=req.cookies.get(names.session)?.value;
  const ip=clientIp(req.headers,cfg.proxyHops);
  const set=(res,n,val,age)=>res.cookies.set(n,val,cookieOpts(cfg.secure,age));
  if(action==='start'&&cfg.authMode==='password'){
   const r=await auth.beginPassword(body.username,body.password,{ip,device:req.headers.get('user-agent')});if(!r)return json({error:'تعذر تسجيل الدخول. تحقق من اسم المستخدم وكلمة المرور أو حاول لاحقاً.'},400);
   if(flow)await auth.cancelFlow(flow);
   const res=json({stage:r.stage});
   if(r.token){await auth.logout(session);set(res,names.flow,'',0);set(res,names.session,r.token,28800);}
   else {await auth.logout(session);set(res,names.session,'',0);set(res,names.flow,r.flowToken,600);}
   return res;
  }
  if(action==='password-change'){
   if(body.password!==body.confirmPassword)return json({error:'كلمتا المرور غير متطابقتين.'},400);
   const r=await auth.changeTemporaryPassword(flow,body.password,{ip,device:req.headers.get('user-agent')});if(!r)return json({error:'تعذر تغيير كلمة المرور. اختر كلمة جديدة قوية من 15 إلى 128 حرفاً أو أعد تسجيل الدخول.'},400);
   await auth.logout(session);const res=json({stage:'complete'});set(res,names.flow,'',0);set(res,names.session,r.token,28800);return res;
  }
  if(action==='start'){
   const r=await auth.begin(body.phone,{ip});if(!r.ok)return invalid();
   if(flow)await auth.cancelFlow(flow);
   const res=json({stage:r.stage});set(res,names.flow,r.token,600);return res;
  }
  if(action==='channel'){const r=await auth.selectChannel(flow,body.channel,{ip});return r?json(r):invalid();}
  if(action==='check'){
   const r=await auth.check(flow,body.code,{ip,device:req.headers.get('user-agent')});if(!r)return invalid();
   const res=json({stage:r.stage,...(r.stage==='channel'?{channels:cfg.phoneChannels}:{})});
   if(r.token){await auth.logout(session);set(res,names.flow,'',0);set(res,names.session,r.token,28800);}
   return res;
  }
  if(action==='logout'||action==='restart'){
   await auth.cancelFlow(flow); if(action==='logout')await auth.logout(session);
   const res=json({stage:'start'});set(res,names.flow,'',0);if(action==='logout')set(res,names.session,'',0);return res;
  }
  if(action==='stepup'){const r=await auth.stepUpStart(session);return r?json(r):invalid();}
  if(action==='stepup-check'){const r=await auth.stepUpCheck(session,body.code,{password:body.password});return r?json(r):invalid();}
  if(action==='enroll'){
   const r=await auth.enroll(session);if(!r)return invalid();
   return json({secret:r.secret,qr:await QRCode.toDataURL(r.uri,{margin:2,width:256})});
  }
  if(action==='confirm-enrollment'){
   const r=await auth.confirmEnrollment(session,body.code);if(!r)return invalid();
   const res=json({stage:'start'});set(res,names.session,'',0);set(res,names.flow,'',0);return res;
  }
  return json({error:'Not found'},404);
 }catch(e){log('error',{event:'auth',kind:e?.code||e?.constructor?.name});return json({error:'الخدمة غير متاحة حالياً.'},503);}
}
