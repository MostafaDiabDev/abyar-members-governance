import {AppError} from '../errors.mjs';
import {limit} from '../auth.mjs';
import {normalizeUsername,readablePassword,validPassword,hashPassword,verifyPassword} from '../passwords.mjs';
import {shape,v} from '../validate.mjs';
import {audit,change,one} from './common.mjs';
const currentRule=x=>{if(!readablePassword(x))throw Error('أدخل كلمة المرور الحالية');return x;};
const newRule=x=>{if(!validPassword(x))throw Error('كلمة مرور من 15 إلى 128 حرفاً');return x;};
const nameRule=x=>{const u=normalizeUsername(x);if(!u)throw Error('اسم مستخدم بالإنجليزية من 3 إلى 40 حرفاً');return u;};
export const account={
 'account.change_credentials':{role:'account',fresh:true,input:shape({currentPassword:currentRule,newUsername:v.opt(nameRule),newPassword:v.opt(newRule),confirmPassword:v.opt(newRule)}),async run(c,{member,m,input:i,deps}){
  if(deps.authMode!=='password')throw new AppError('password_mode_unavailable');
  if(!await limit(c,'password:self:'+member.id,600,10))return {denied:true};
  const row=await one(c,'SELECT username,password_hash,password_temp_expires_at FROM members WHERE id=$1',[member.id]);
  if(!row?.password_hash||row.password_temp_expires_at||!await verifyPassword(i.currentPassword,row.password_hash))return {denied:true};
  const username=i.newUsername||row.username;
  if(i.newPassword!==i.confirmPassword)throw new AppError('invalid_input',400,{fields:{confirmPassword:'كلمتا المرور غير متطابقتين'}});
  if(!i.newPassword&&username===row.username)throw new AppError('same_credentials');
  if(i.newPassword&&(!validPassword(i.newPassword,username)||await verifyPassword(i.newPassword,row.password_hash)))throw new AppError('invalid_input',400,{fields:{newPassword:'اختر كلمة مرور جديدة لا تحتوي اسم المستخدم'}});
  const digest=i.newPassword?await hashPassword(i.newPassword):row.password_hash;
  if(!(await one(c,'SELECT rotate_login_credentials($1,$2,$3) AS version',[member.id,username,digest])).version)throw new AppError('conflict');
  await audit(c,member,'member.credentials_changed','member',member.id,{usernameChanged:username!==row.username,passwordChanged:!!i.newPassword});
  return {relogin:true};
 },afterCommit(r){if(r.denied)throw new AppError('password_verification_failed',400);return r;}},
 'sessions.revoke':{role:'account',input:shape({id:v.id}),async run(c,{member,input}){await change(c,'UPDATE sessions SET revoked_at=now() WHERE public_id=$1 AND member_id=$2 AND revoked_at IS NULL RETURNING public_id',[input.id,member.id]);await audit(c,member,'session.revoked','session',input.id);}},
 'sessions.revoke_others':{role:'account',input:shape({}),async run(c,{member,m}){await c.query('UPDATE sessions SET revoked_at=now() WHERE member_id=$1 AND token_hash<>$2 AND revoked_at IS NULL',[member.id,m.token_hash]);await audit(c,member,'session.others_revoked','session',null);}},
 'notifications.read':{role:'member',input:shape({id:v.opt(v.id)}),async run(c,{member,input}){await c.query('UPDATE notifications SET read_at=now() WHERE member_id=$1 AND read_at IS NULL AND ($2::uuid IS NULL OR id=$2)',[member.id,input.id]);}},
 'notifications.preferences':{role:'member',input:shape({emailEnabled:v.bool}),async run(c,{member,input}){await c.query('INSERT INTO notification_preferences(member_id,email_enabled) VALUES($1,$2) ON CONFLICT(member_id) DO UPDATE SET email_enabled=excluded.email_enabled',[member.id,input.emailEnabled]);}},
 // Undecided policies stay off until the administrator records who approved them and where.
 'settings.set':{role:'admin',fresh:true,input:shape({key:v.oneOf(['policy.result_disclosure','policy.identity_recovery','notifications.email','policy.portfolio_disclosure','policy.calendar_export','policy.institutional_workspace']),enabled:v.bool,reference:v.text(3,300)}),async run(c,{member,input:i}){
  const value=JSON.stringify({enabled:i.enabled,reference:i.reference});
  await c.query('INSERT INTO settings(key,value,updated_by) VALUES($1,$2,$3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by',[i.key,value,member.id]);await audit(c,member,'setting.changed','setting',i.key,{enabled:i.enabled,reference:i.reference});
 }}
};
