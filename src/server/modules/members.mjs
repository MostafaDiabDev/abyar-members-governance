import {AppError} from '../errors.mjs';
import {normalizeUsername,validPassword,hashPassword} from '../passwords.mjs';
import {shape,v} from '../validate.mjs';
import {one,need,audit,notify,rows,change} from './common.mjs';
const fields={memberNo:v.text(1,30),name:v.text(2,150),joinedOn:v.day};
export const createFields={...fields,phone:v.phone,email:v.email,isBoard:v.bool};
const usernameRule=x=>{const u=normalizeUsername(x);if(!u)throw Error('اسم مستخدم بالإنجليزية (3–40 حرفاً أو رقماً، ويمكن استخدام . _ -)');return u;};
const passwordRule=x=>{if(!validPassword(x))throw Error('كلمة مرور من 15 إلى 128 حرفاً، دون أحرف تحكم');return x;};
const credentialFields={username:v.opt(usernameRule),temporaryPassword:v.opt(passwordRule)};
async function initialDigest(i){
 if(!i.username||!validPassword(i.temporaryPassword,i.username))throw new AppError('invalid_input',400,{fields:{username:!i.username?'مطلوب':undefined,temporaryPassword:'كلمة مرور قوية من 15 إلى 128 حرفاً لا تحتوي اسم المستخدم'}});
 return hashPassword(i.temporaryPassword);
}
export async function insertMember(c,actor,i,source,digest=null){
 const r=await one(c,`INSERT INTO members(member_no,name,phone,email,is_board,joined_at,username,password_hash,password_temp_expires_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,CASE WHEN $8::text IS NULL THEN NULL ELSE now()+interval '7 days' END) RETURNING id`,[i.memberNo,i.name,i.phone,i.email,i.isBoard,i.joinedOn,digest?i.username:null,digest]);
 await audit(c,actor,'member.created','member',r.id,{memberNo:i.memberNo,isBoard:i.isBoard,source});
 return r.id;
}
const target=(c,id)=>need(c,'SELECT id,name,status,is_board,is_admin FROM members WHERE id=$1 AND member_no IS NOT NULL FOR NO KEY UPDATE',[id]);
export const revokeAll=async(c,id)=>{
 await c.query('UPDATE sessions SET revoked_at=now() WHERE member_id=$1 AND revoked_at IS NULL',[id]);
 await c.query("UPDATE login_flows SET stage='locked' WHERE member_id=$1 AND stage NOT IN ('complete','locked')",[id]);
};
const reason=v.text(5,500);
export const members={
 'members.create':{role:'admin',fresh:true,input:shape({...createFields,...credentialFields}),async run(c,{member,input,deps}){
  const mode=deps.authMode||'otp';
  if(mode!=='password'&&(input.username||input.temporaryPassword))throw new AppError('password_mode_unavailable');
  const digest=mode==='password'?await initialDigest(input):null;
  const id=await insertMember(c,member,input,'form',digest);if(input.isBoard)await tellBoard(c,member,input.name,true,id);return {id};
 }},
 'members.provision_credentials':{role:'admin',fresh:true,input:shape({id:v.id,...credentialFields}),async run(c,{member,input,deps}){
  if(deps.authMode!=='password')throw new AppError('password_mode_unavailable');
  const digest=await initialDigest(input);
  if(!(await one(c,'SELECT issue_initial_credentials($1,$2,$3) AS issued',[input.id,input.username,digest])).issued)throw new AppError('credentials_already_issued');
  await audit(c,member,'member.credentials_issued','member',input.id);return {id:input.id};
 }},
 'members.update':{role:'admin',fresh:true,input:shape({id:v.id,...fields}),async run(c,{member,input}){
  const old=await need(c,'SELECT member_no,name,joined_at FROM members WHERE id=$1 AND member_no IS NOT NULL FOR NO KEY UPDATE',[input.id]);
  await c.query('UPDATE members SET member_no=$2,name=$3,joined_at=$4 WHERE id=$1',[input.id,input.memberNo,input.name,input.joinedOn]);
  await audit(c,member,'member.updated','member',input.id,{from:{memberNo:old.member_no,joined:old.joined_at},to:{memberNo:input.memberNo,joined:input.joinedOn},nameChanged:old.name!==input.name});
 }},
 'members.set_status':{role:'admin',fresh:true,input:shape({id:v.id,status:v.oneOf(['active','disabled']),reason}),async run(c,{member,input}){
  if(input.id===member.id)throw new AppError('self_change');
  const m=await target(c,input.id);if(m.status===input.status)throw new AppError('conflict');
  await c.query('UPDATE members SET status=$2 WHERE id=$1',[input.id,input.status]);await revokeAll(c,input.id);
  await audit(c,member,input.status==='active'?'member.activated':'member.suspended','member',input.id,{reason:input.reason});
 }},
 'members.set_board':{role:'admin',fresh:true,input:shape({id:v.id,isBoard:v.bool,reason}),async run(c,{member,input}){
  const m=await target(c,input.id);if(m.is_admin)throw new AppError('admin_board');if(m.is_board===input.isBoard)throw new AppError('conflict');
  await c.query('UPDATE members SET is_board=$2 WHERE id=$1',[input.id,input.isBoard]);await revokeAll(c,input.id);
  await audit(c,member,input.isBoard?'member.board_granted':'member.board_revoked','member',input.id,{reason:input.reason});
  await tellBoard(c,member,m.name,input.isBoard,input.id);
 }},
 'members.revoke_sessions':{role:'admin',fresh:true,input:shape({id:v.id,reason}),async run(c,{member,input}){
  if(input.id===member.id)throw new AppError('self_change');await target(c,input.id);await revokeAll(c,input.id);
  await audit(c,member,'member.sessions_revoked','member',input.id,{reason:input.reason});
 }},
 'imports.commit':{role:'admin',fresh:true,input:shape({id:v.id}),async run(c,{member,input}){
  // RLS exposes a row for update only while it is an open preview of the same administrator.
  const imp=await one(c,'SELECT id,kind,status,error_count,payload,expires_at>now() AS live FROM imports WHERE id=$1 AND actor_id=$2 FOR UPDATE',[input.id,member.id]);
  if(imp?.status!=='preview'||!imp.live||!imp.payload)throw new AppError('import_expired');
  if(imp.error_count>0)throw new AppError('import_invalid');
  // All rows or none: any conflict that appeared since the preview aborts the transaction.
  if(imp.kind==='members')for(const r of imp.payload)await insertMember(c,member,r,'import:'+imp.id);
  else{const {insertEntry}=await import('./ledger.mjs');for(const r of imp.payload)await insertEntry(c,member,r,'import:'+imp.id);}
  await c.query("UPDATE imports SET status='committed',payload=NULL,committed_at=now() WHERE id=$1",[imp.id]);
  await audit(c,member,'import.committed','import',imp.id,{kind:imp.kind,rows:imp.payload.length});return {rows:imp.payload.length};
 }}
};
// Board composition changes are visible to the whole board: an extra safeguard against silently added approvers.
async function tellBoard(c,actor,name,granted,id){
 const ids=(await rows(c,"SELECT id FROM members WHERE is_board AND status='active' AND id<>$1",[id])).map(x=>x.id);
 await notify(c,ids,(granted?'انضم إلى مجلس الإدارة: ':'غادر مجلس الإدارة: ')+name,'member',id);
}
