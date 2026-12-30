import {randomBytes,createHash} from 'node:crypto';
import {encryptSecret,decryptSecret,newTotp,validateTotp} from './totp.mjs';
import {canAdmin} from '../domain/policy.mjs';
const freshToken=()=>randomBytes(32).toString('base64url');
export const hash=value=>createHash('sha256').update(value).digest('hex');
const validToken=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
export function normalizePhone(input){
 if(typeof input!=='string')return null;
 let phone=input.trim().replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[\s()-]/g,'');
 if(/^05\d{8}$/.test(phone))phone='+966'+phone.slice(1);
 if(/^00966/.test(phone))phone='+'+phone.slice(2);
 return /^\+[1-9]\d{7,14}$/.test(phone)?phone:null;
}
const first=async(c,sql,params=[]) => (await c.query(sql,params)).rows[0];
const audit=(c,id,action)=>c.query("INSERT INTO audit_events(actor_id,action,entity_type) VALUES($1,$2,'auth')",[id,action]);
const safe=async(fn)=>{try{return await fn();}catch{return null;}};
export async function limit(c,bucket,seconds,max){
 const r=await first(c,`INSERT INTO auth_limits(bucket,window_start,hits) VALUES($1,now(),1)
 ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN auth_limits.window_start<=now()-($2::int*interval '1 second') THEN 1 ELSE auth_limits.hits+1 END,
 window_start=CASE WHEN auth_limits.window_start<=now()-($2::int*interval '1 second') THEN now() ELSE auth_limits.window_start END RETURNING hits`,[bucket,seconds]);
 return r.hits<=max;
}
async function readSession(c,token,{lock=false}={}){
 if(!validToken(token))return null;
 return first(c,`SELECT m.id,m.member_no,m.name,m.status,m.is_board,m.is_admin,m.totp_secret,m.totp_last_step,m.auth_version,
  s.token_hash,s.public_id,s.created_at,s.verified_totp,m.phone,m.email,
  greatest(s.created_at,coalesce(s.reauth_at,s.created_at)) AS proven_at,
  greatest(s.created_at,coalesce(s.reauth_at,s.created_at))>now()-interval '10 minutes' AS fresh
  FROM sessions s JOIN members m ON m.id=s.member_id
  WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()
    AND s.last_seen>now()-interval '20 minutes' AND m.status='active' AND m.auth_version=s.auth_version
    AND (m.totp_secret IS NULL OR s.verified_totp) ${lock?'FOR NO KEY UPDATE OF m,s':''}`,[hash(token)]);
}
const publicMember=m=>({id:m.id,memberNo:m.member_no,name:m.name,isBoard:m.is_board,isAdmin:canAdmin(m),totpEnabled:!!m.totp_secret});
async function finish(c,flow,m,verifiedTotp,device){
 const token=freshToken();
 await c.query("UPDATE login_flows SET stage='complete' WHERE token_hash=$1",[flow.token_hash]);
 await c.query("INSERT INTO sessions(token_hash,member_id,auth_version,expires_at,verified_totp,device) VALUES($1,$2,$3,now()+interval '8 hours',$4,$5)",[hash(token),m.id,m.auth_version,verifiedTotp,deviceLabel(device)]);
 await audit(c,m.id,'login.completed');
 return {stage:'complete',token};
}
// Coarse label only (browser family and platform); the raw user agent is not retained.
export function deviceLabel(ua){
 if(typeof ua!=='string'||!ua)return null;
 const os=/iPhone|iPad/.test(ua)?'iOS':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Mac OS/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'';
 const browser=/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/Chrome\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'';
 return [browser,os].filter(Boolean).join(' · ')||null;
}
// defer: how OTP delivery is run after the flow is committed. The web runtime passes Next's after(), so that the response
// initial response does not wait for a provider call. Default awaits (tests, scripts).
export function createAuth({db,provider,key,defer=fn=>fn(),log=()=>{},smsDailyLimit=200,emailDailyLimit=200,phoneChannels=['sms']}){
 return {
  async begin(input,{ip}={}){
   const phone=normalizePhone(input);
   if(!phone)return {ok:false};
   let delivery=null;
   const result=await db.tx(async c=>{
    if(ip&&!await limit(c,'ip:start:'+hash(ip),600,10)){log('auth.ip_limited',{stage:'start'});return {ok:false};}
    // Global budget prevents pumping; per phone budget prevents targeted spam. Add trusted ingress IP throttling before go-live.
    if(!await limit(c,'global:start',60,30)||!await limit(c,'phone:'+hash(phone),600,3)){log('auth.start_limited');return {ok:false};}
    const m=await first(c,"SELECT id,email,auth_version FROM members WHERE phone=$1 AND status='active' FOR NO KEY UPDATE",[phone]);
    const token=freshToken();
    if(m){
     await c.query("UPDATE login_flows SET stage='locked' WHERE member_id=$1 AND stage IN ('phone','email','totp')",[m.id]);
     if(await limit(c,'global:login-email-day',86400,emailDailyLimit))delivery=m.email;else log('auth.email_budget_exhausted');
    }
    // Unknown member and delivery failure receive the same public response as valid member.
    await c.query("INSERT INTO login_flows(token_hash,member_id,auth_version,stage,expires_at) VALUES($1,$2,$3,'email',now()+interval '10 minutes')",[hash(token),m?.id??null,m?.auth_version??null]);
    return {ok:true,token,stage:'email'};
   });
   if(delivery)await defer(async()=>{
    const sid=await safe(()=>provider.send('email',delivery));
    if(!sid){log('auth.delivery_failed',{channel:'email'});return;}
    await db.tx(c=>c.query("UPDATE login_flows SET email_sid=$2 WHERE token_hash=$1 AND stage='email' AND email_sid IS NULL",[hash(result.token),sid]));
   });
   return result;
  },
  async stage(token){
   if(!validToken(token))return null;
   return db.tx(async c=>{
    const f=await first(c,"SELECT f.stage,f.phone_channel FROM login_flows f LEFT JOIN members m ON m.id=f.member_id WHERE f.token_hash=$1 AND f.expires_at>now() AND f.stage IN ('phone','email','totp') AND (f.member_id IS NULL OR (m.status='active' AND m.auth_version=f.auth_version))",[hash(token)]);
    return f?.stage==='phone'&&!f.phone_channel?'channel':f?.stage??null;
   });
  },
  // Reserve the chosen channel and shared phone budget before any external call.
  // No channel switch, automatic fallback or second delivery within the same flow.
  async selectChannel(token,channel,{ip}={}){
   if(!validToken(token)||!['sms','whatsapp'].includes(channel)||!phoneChannels.includes(channel))return null;
   const delivery=await db.tx(async c=>{
    if(ip&&!await limit(c,'ip:channel:'+hash(ip),600,10))return null;
    if(!await limit(c,'global:channel',60,30))return null;
    const hint=await first(c,'SELECT member_id FROM login_flows WHERE token_hash=$1',[hash(token)]);
    if(!hint?.member_id)return null;
    const m=await first(c,'SELECT id,phone,status,auth_version FROM members WHERE id=$1 FOR NO KEY UPDATE',[hint.member_id]);
    const f=await first(c,"SELECT * FROM login_flows WHERE token_hash=$1 AND expires_at>now() FOR UPDATE",[hash(token)]);
    if(!m||m.status!=='active'||!f||f.auth_version!==m.auth_version||f.stage!=='phone'||!f.email_sid||f.phone_channel||f.phone_sid)return null;
    if(!await limit(c,'global:sms-day',86400,smsDailyLimit)){log('auth.sms_budget_exhausted');return null;}
    await c.query('UPDATE login_flows SET phone_channel=$2 WHERE token_hash=$1',[f.token_hash,channel]);
    return {phone:m.phone,hash:f.token_hash};
   });
   if(!delivery)return null;
   await defer(async()=>{
    const sid=await safe(()=>provider.send('phone',delivery.phone,channel));
    if(!sid){log('auth.delivery_failed',{channel});return;}
    await db.tx(c=>c.query("UPDATE login_flows SET phone_sid=$2 WHERE token_hash=$1 AND stage='phone' AND phone_channel=$3 AND phone_sid IS NULL AND expires_at>now()",[delivery.hash,sid,channel]));
   });
   return {stage:'phone'};
  },
  async check(token,code,{ip,device}={}){
   if(!validToken(token)||typeof code!=='string'||!/^\d{6}$/.test(code))return null;
   return db.tx(async c=>{
    if(ip&&!await limit(c,'ip:check:'+hash(ip),600,60)){log('auth.ip_limited',{stage:'check'});return null;}
    if(!await limit(c,'global:check',60,150)){log('auth.check_limited');return null;}
    const hint=await first(c,'SELECT member_id FROM login_flows WHERE token_hash=$1',[hash(token)]);
    if(!hint)return null;
    const m=hint.member_id?await first(c,"SELECT * FROM members WHERE id=$1 FOR NO KEY UPDATE",[hint.member_id]):null;
    const f=await first(c,"SELECT * FROM login_flows WHERE token_hash=$1 AND expires_at>now() FOR UPDATE",[hash(token)]);
    if(!f||!['phone','email','totp'].includes(f.stage)||f.attempts>=5||(f.stage==='phone'&&!f.phone_channel))return null;
    const tries=f.attempts+1;
    await c.query("UPDATE login_flows SET attempts=$2,stage=CASE WHEN $2>=5 THEN 'locked' ELSE stage END WHERE token_hash=$1",[f.token_hash,tries]);
const failed=async()=>{if(tries>=5){log('auth.flow_locked',{member:m?.id??null,stage:f.stage});if(m)await audit(c,m.id,'login.locked');}return null;};
    if(!m||m.status!=='active'||m.auth_version!==f.auth_version)return null;
    if(f.stage==='email'){
     if(!f.email_sid||!await safe(()=>provider.check('email',f.email_sid,code)))return failed();
     await c.query("UPDATE login_flows SET stage='phone',attempts=0 WHERE token_hash=$1",[f.token_hash]);
     await audit(c,m.id,'login.email_verified');return {stage:'channel'};
    }
    if(f.stage==='phone'){
     if(!f.phone_channel||!phoneChannels.includes(f.phone_channel)||!f.phone_sid||!await safe(()=>provider.check('phone',f.phone_sid,code)))return failed();
     await audit(c,m.id,'login.phone_verified');
     if(m.totp_secret){await c.query("UPDATE login_flows SET stage='totp',attempts=0 WHERE token_hash=$1",[f.token_hash]);return {stage:'totp'};}
     return finish(c,f,m,false,device);
    }
    if(!m.totp_secret)return null;
    const step=validateTotp(decryptSecret(m.totp_secret,key,m.id),code,m.totp_last_step);
    if(step===null)return failed();
    await c.query('UPDATE members SET totp_last_step=$2 WHERE id=$1',[m.id,step]);
    return finish(c,f,m,true,device);
   });
  },
  async member(token){
   return db.tx(async c=>{
    const m=await readSession(c,token,{lock:true});if(!m)return null;
    await c.query('UPDATE sessions SET last_seen=now() WHERE token_hash=$1',[m.token_hash]);
    return publicMember(m);
   });
  },
  async withMember(token,fn){
   return db.tx(async c=>{
    const m=await readSession(c,token,{lock:true});if(!m)return null;
    await c.query('UPDATE sessions SET last_seen=now() WHERE token_hash=$1',[m.token_hash]);
    await c.query("SELECT set_config('portal.actor_id',$1,true)",[m.id]);
    // Future data-access functions must use this same transaction, never browser IDs.
    return fn(c,publicMember(m),m);
   });
  },
  // Step-up before sensitive operations. Enrolled members prove possession with TOTP; others repeat phone AND email.
  // This never creates a session and never substitutes for any login stage.
  async stepUpStart(token){
   return this.withMember(token,async(c,member,m)=>{
    if(m.totp_secret)return {stage:'totp'};
    if(!await limit(c,'stepup:send:'+member.id,600,3)||!await limit(c,'global:sms-day',86400,smsDailyLimit)){log('auth.stepup_limited',{member:member.id});return null;}
    const sid=await safe(()=>provider.send('phone',m.phone));if(!sid)return null;
    await c.query(`INSERT INTO step_ups(session_hash,stage,sid,expires_at) VALUES($1,'phone',$2,now()+interval '10 minutes')
     ON CONFLICT(session_hash) DO UPDATE SET stage='phone',sid=excluded.sid,attempts=0,expires_at=excluded.expires_at`,[m.token_hash,sid]);
    return {stage:'phone'};
   });
  },
  async stepUpCheck(token,code){
   if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
   return this.withMember(token,async(c,member,m)=>{
    if(!await limit(c,'stepup:check:'+member.id,600,10)){log('auth.stepup_limited',{member:member.id});return null;}
    const done=async()=>{
     await c.query('DELETE FROM step_ups WHERE session_hash=$1',[m.token_hash]);
     await c.query('UPDATE sessions SET reauth_at=now() WHERE token_hash=$1',[m.token_hash]);
     await audit(c,m.id,'stepup.completed');return {stage:'done'};
    };
    if(m.totp_secret){
     const step=validateTotp(decryptSecret(m.totp_secret,key,m.id),code,m.totp_last_step);if(step===null)return null;
     await c.query('UPDATE members SET totp_last_step=$2 WHERE id=$1',[m.id,step]);return done();
    }
    const s=await first(c,'SELECT * FROM step_ups WHERE session_hash=$1 AND expires_at>now() AND attempts<5 FOR UPDATE',[m.token_hash]);if(!s)return null;
    await c.query('UPDATE step_ups SET attempts=attempts+1 WHERE session_hash=$1',[m.token_hash]);
    if(!await safe(()=>provider.check(s.stage,s.sid,code)))return null;
    if(s.stage==='email')return done();
    const sid=await safe(()=>provider.send('email',m.email));if(!sid)return null;
    await c.query("UPDATE step_ups SET stage='email',sid=$2,attempts=0 WHERE session_hash=$1",[m.token_hash,sid]);
    return {stage:'email'};
   });
  },
  async logout(token){
   if(!validToken(token))return;
   return db.tx(c=>c.query('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1',[hash(token)]));
  },
  async cancelFlow(token){
   if(!validToken(token))return;
   return db.tx(c=>c.query("UPDATE login_flows SET stage='locked' WHERE token_hash=$1 AND stage IN ('phone','email','totp')",[hash(token)]));
  },
  async enroll(token){
   return this.withMember(token,async(c,member,m)=>{
    if(m.totp_secret||Date.now()-new Date(m.proven_at).getTime()>300000)return null;
    if(!await limit(c,'totp:enroll:'+member.id,600,3))return null;
    const fresh=newTotp(member.memberNo);
    await c.query(`INSERT INTO totp_enrollments(member_id,session_hash,encrypted_secret,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')
     ON CONFLICT(member_id) DO UPDATE SET session_hash=excluded.session_hash,encrypted_secret=excluded.encrypted_secret,expires_at=excluded.expires_at,attempts=0`,[m.id,m.token_hash,encryptSecret(fresh.secret,key,m.id)]);
    return fresh;
   });
  },
  async confirmEnrollment(token,code){
   if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
   return this.withMember(token,async(c,member,m)=>{
    if(m.totp_secret||Date.now()-new Date(m.proven_at).getTime()>300000)return null;
    const e=await first(c,'SELECT * FROM totp_enrollments WHERE member_id=$1 AND session_hash=$2 AND expires_at>now() AND attempts<5 FOR UPDATE',[m.id,m.token_hash]);
    if(!e)return null;
    await c.query('UPDATE totp_enrollments SET attempts=attempts+1 WHERE member_id=$1',[m.id]);
    const step=validateTotp(decryptSecret(e.encrypted_secret,key,m.id),code,null);
    if(step===null)return null;
    await c.query('UPDATE members SET totp_secret=$2,totp_last_step=$3,auth_version=auth_version+1 WHERE id=$1',[m.id,e.encrypted_secret,step]);
    await c.query('UPDATE sessions SET revoked_at=now() WHERE member_id=$1',[m.id]);
    await c.query("UPDATE login_flows SET stage='locked' WHERE member_id=$1 AND stage IN ('phone','email','totp')",[m.id]);
    await c.query('DELETE FROM totp_enrollments WHERE member_id=$1',[m.id]);
    await audit(c,m.id,'totp.enrolled');return {ok:true};
   });
  }
 };
}
