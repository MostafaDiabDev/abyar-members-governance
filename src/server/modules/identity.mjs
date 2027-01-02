import {AppError} from '../errors.mjs';
import {hash,limit} from '../auth.mjs';
import {authorized} from '../actions.mjs';
import {shape,v} from '../validate.mjs';
import {one,need,audit,notify,rows,adminIds} from './common.mjs';
const reason=v.text(5,1000),evidence=v.text(3,200);
const contact=(kind,value)=>shape({value:kind==='phone'?v.phone:v.email})({value}).value;
async function ensureFree(c,kind,value){
 if(await one(c,`SELECT 1 FROM members WHERE ${kind==='phone'?'phone':'email'}=$1`,[value]))throw new AppError(kind==='phone'?'duplicate_phone':'duplicate_email');
}
const boardExcept=async(c,...ids)=>(await rows(c,"SELECT id FROM members WHERE is_board AND status='active' AND NOT id=ANY($1::uuid[])",[ids])).map(x=>x.id);
export const identity={
 // Own contact change: prove the new channel first, then administrative approval applies it.
 'identity.request_contact':{role:'member',fresh:true,input:shape({channel:v.oneOf(['phone','email']),value:v.text(3,254),reason}),async run(c,{member,m,input,deps}){
  if(deps.authMode==='password')throw new AppError('verification_deferred');
  const value=contact(input.channel,input.value);if(value===m[input.channel])throw new AppError('same_contact');
  // Reserve before any provider call. Both failed sends and successful sends consume the quota.
  if(await one(c,"SELECT 1 FROM identity_requests WHERE subject_id=$1 AND kind='contact_change' AND status IN ('verifying','pending')",[member.id]))throw new AppError('request_already_open');
  const used=await one(c,"SELECT count(*)::int AS n FROM identity_requests WHERE requested_by=$1 AND created_at>now()-interval '1 day'",[member.id]);
  if(used.n>=3)return {limited:true};
  await ensureFree(c,input.channel,value);
  const recipientOk=await limit(c,'identity:recipient:'+hash(value),600,3);
  const globalOk=input.channel==='phone'?await limit(c,'global:sms-day',86400,deps.smsDailyLimit??200):await limit(c,'identity:email-day',86400,200);
  if(!recipientOk||!globalOk)return {limited:true};
  const r=await one(c,`INSERT INTO identity_requests(kind,subject_id,requested_by,${input.channel==='phone'?'new_phone':'new_email'},reason,status) VALUES('contact_change',$1,$1,$2,$3,'verifying') RETURNING id`,[member.id,value,input.reason]);
  await audit(c,member,'identity.requested','identity_request',r.id,{kind:'contact_change',channel:input.channel});return {id:r.id,channel:input.channel,value};
 },async afterCommit(r,{auth,token,deps}){
  if(r.limited)throw new AppError('delivery_limited',429);
  let sid=null;try{sid=await deps.provider.send(r.channel,r.value);}catch{}
  await authorized(auth,token,{role:'member'},async(c,member)=>{
   await need(c,"SELECT id FROM identity_requests WHERE id=$1 AND requested_by=$2 AND status='verifying' AND expires_at>now() FOR UPDATE",[r.id,member.id]);
   if(sid)await c.query('UPDATE identity_requests SET verify_sid=$2 WHERE id=$1',[r.id,sid]);
   else{await c.query("UPDATE identity_requests SET status='cancelled' WHERE id=$1",[r.id]);await audit(c,member,'identity.delivery_failed','identity_request',r.id);}
  });
  if(!sid)throw new AppError('delivery_failed',503);
  return {id:r.id};
 }},
 'identity.verify_contact':{role:'member',input:shape({id:v.id,code:v.text(6,6)}),async run(c,{member,input,deps}){
  if(deps.authMode==='password')throw new AppError('verification_deferred');
  const r=await need(c,"SELECT id,new_phone,verify_sid,verify_attempts FROM identity_requests WHERE id=$1 AND subject_id=$2 AND requested_by=$2 AND status='verifying' AND expires_at>now() FOR UPDATE",[input.id,member.id]);
  if(!r.verify_sid||r.verify_attempts>=5)throw new AppError('request_not_open');
  await c.query('UPDATE identity_requests SET verify_attempts=verify_attempts+1 WHERE id=$1',[r.id]);
  let ok=false;try{ok=await deps.provider.check(r.new_phone?'phone':'email',r.verify_sid,input.code);}catch{}
  if(!ok)return {verified:false}; // returned, not thrown, so that the attempt counter is committed
  await c.query("UPDATE identity_requests SET status='pending',verified_at=now(),verify_sid=NULL WHERE id=$1",[r.id]);
  await audit(c,member,'identity.channel_verified','identity_request',r.id);
  await notify(c,member.isAdmin?await boardExcept(c,member.id):await adminIds(c),'طلب تغيير بيانات تواصل بانتظار الاعتماد','identity',r.id);return {verified:true};
 }},
 // On behalf of a member who lost access. Always needs a different board member to approve (enforced in SQL).
 'identity.request_for_member':{role:'board',fresh:true,input:shape({memberId:v.id,kind:v.oneOf(['phone','email','totp_reset']),value:v.opt(v.text(3,254)),reason,evidence}),async run(c,{member,input}){
  if(input.memberId===member.id)throw new AppError('self_change');
  const s=await need(c,'SELECT id,phone,email,totp_secret IS NOT NULL AS enrolled FROM members WHERE id=$1 AND member_no IS NOT NULL',[input.memberId]);
  let phone=null,email=null;
  if(input.kind==='totp_reset'){if(!s.enrolled)throw new AppError('not_enrolled');}
  else{const value=contact(input.kind,input.value??'');if(value===s[input.kind])throw new AppError('same_contact');await ensureFree(c,input.kind,value);if(input.kind==='phone')phone=value;else email=value;}
  return open(c,member,{kind:phone||email?'contact_change':'totp_reset',subject:s.id,phone,email,reason:input.reason,evidence:input.evidence});
 }},
 'identity.transfer_admin':{role:'admin',fresh:true,input:shape({memberId:v.id,reason,evidence}),async run(c,{member,input}){
  const s=await need(c,'SELECT id,is_board,status FROM members WHERE id=$1',[input.memberId]);if(s.id===member.id||!s.is_board||s.status!=='active')throw new AppError('invalid_transfer');
  return open(c,member,{kind:'admin_transfer',subject:s.id,phone:null,email:null,reason:input.reason,evidence:input.evidence});
 }},
 'identity.cancel':{role:'member',input:shape({id:v.id}),async run(c,{member,input}){
  await need(c,"SELECT id FROM identity_requests WHERE id=$1 AND requested_by=$2 AND status IN ('verifying','pending') FOR UPDATE",[input.id,member.id]);
  await c.query("UPDATE identity_requests SET status='cancelled',verify_sid=NULL WHERE id=$1",[input.id]);await audit(c,member,'identity.cancelled','identity_request',input.id);
 }},
 'identity.decide':{role:'board',fresh:true,input:shape({id:v.id,approve:v.bool,note:v.text(5,500)}),async run(c,{input}){
  return {status:(await one(c,'SELECT decide_identity_request($1,$2,$3) AS s',[input.id,input.approve,input.note])).s};
 }}
};
async function open(c,member,r){
 const x=await one(c,"INSERT INTO identity_requests(kind,subject_id,requested_by,new_phone,new_email,reason,evidence_reference,status) VALUES($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING id",[r.kind,r.subject,member.id,r.phone,r.email,r.reason,r.evidence]);
 await audit(c,member,'identity.requested','identity_request',x.id,{kind:r.kind,subject:r.subject});
 await notify(c,await boardExcept(c,member.id,r.subject),'طلب هوية يحتاج اعتماد عضو مجلس ثانٍ','identity',x.id);
 // The affected person always learns about an attempt made on their behalf.
 await notify(c,[r.subject],'قُدم طلب لتغيير بيانات الدخول أو صلاحيات حسابك','identity',x.id);return {id:x.id};
}
