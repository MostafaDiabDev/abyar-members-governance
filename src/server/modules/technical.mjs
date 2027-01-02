import {AppError} from '../errors.mjs';
import {normalizeUsername,validPassword,readablePassword,hashPassword,verifyPassword} from '../passwords.mjs';
import {shape,v} from '../validate.mjs';
import {one} from './common.mjs';
import {limit} from '../auth.mjs';
const username=x=>{const u=normalizeUsername(x);if(!u)throw Error('اسم مستخدم بالإنجليزية من 3 إلى 40 حرفاً');return u;};
const password=x=>{if(!validPassword(x))throw Error('كلمة مرور من 15 إلى 128 حرفاً');return x;};
const current=x=>{if(!readablePassword(x))throw Error('أدخل كلمة المرور الحالية');return x;};
export const technical={
 'technical.create_director':{role:'technical',fresh:true,input:shape({memberNo:v.text(1,30),name:v.text(2,150),phone:v.phone,email:v.email,joinedOn:v.day,username,temporaryPassword:password}),async run(c,{m,input:i,deps}){
  if(deps.authMode!=='password')throw new AppError('password_mode_unavailable');
  if(!m.totp_secret||!m.verified_totp)throw new AppError('technical_totp_required',403);
  if(!validPassword(i.temporaryPassword,i.username))throw new AppError('invalid_input',400,{fields:{temporaryPassword:'كلمة مرور قوية لا تحتوي اسم المستخدم'}});
  const digest=await hashPassword(i.temporaryPassword);
  const {id}=await one(c,'SELECT create_initial_director($1,$2,$3,$4,$5,$6,$7) AS id',[i.memberNo,i.name,i.phone,i.email,i.joinedOn,i.username,digest]);
  return {id};
 }},
 'technical.change_email':{role:'technical',fresh:true,input:shape({email:v.email,currentPassword:current}),async run(c,{member,input:i,deps}){
  if(deps.authMode!=='password')throw new AppError('password_mode_unavailable');
  if(!await limit(c,'technical:contact:'+member.id,600,10))return {denied:true};
  const row=await one(c,'SELECT password_hash FROM members WHERE id=$1',[member.id]);
  if(!await verifyPassword(i.currentPassword,row?.password_hash))return {denied:true};
  if(!(await one(c,'SELECT technical_change_email($1) AS changed',[i.email])).changed)throw new AppError('conflict');
  return {relogin:true};
 },afterCommit(r){if(r.denied)throw new AppError('password_verification_failed',400);return r;}}
};
