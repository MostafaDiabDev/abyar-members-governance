import test from 'node:test';
import assert from 'node:assert/strict';
import {start} from './harness.mjs';
import {hashPassword} from '../../src/server/passwords.mjs';
const s=await start({authMode:'password'}),{url,w}=s;
const temporary='Synthetic-First#786pass',personal='Random-Member#928pass',next='Updated-Member#362pass';
const client=()=>{
 const cookies=new Map();
 return async(path,body,origin=url)=>{
  const r=await fetch(url+path,{method:body===undefined?'GET':'POST',redirect:'manual',headers:{cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
  for(const c of r.headers.getSetCookie()){const [pair]=c.split(';'),i=pair.indexOf('='),k=pair.slice(0,i),v=pair.slice(i+1);if(v)cookies.set(k,v);else cookies.delete(k);}
  return r;
 };
};
test('optimized HTTP server: password-only credentials, admin issuance, first-login gate, own profile and logout',async()=>{
 const admin=client(),member=client();
 const digest=await hashPassword(personal);
 await w.pg.query("UPDATE portal.members SET username='director.test',password_hash=$2 WHERE id=$1",[w.admin.id,digest]);
 const post=(c,path,b)=>c('/api/auth/'+path,b);
 assert.equal((await (await admin('/api/auth/status')).json()).authMode,'password');
 assert.equal((await post(admin,'start',{phone:w.admin.phone})).status,400);
 assert.equal((await admin('/api/auth/start',{username:'director.test',password:personal},'https://other.invalid')).status,403);
 assert.equal((await post(admin,'start',{username:'director.test',password:personal})).status,200);
 const create={memberNo:'NEW',name:'Synthetic password test member',phone:'+966522222222',email:'password-test@example.invalid',joinedOn:'2026-01-01',isBoard:false,username:'new.test',temporaryPassword:temporary};
 const made=await admin('/api/actions/members.create',create);assert.equal(made.status,200);const {id}=await made.json();assert(id);
 const a=await post(member,'start',{username:'new.test',password:temporary});assert.equal((await a.json()).stage,'password_change');assert.match(a.headers.get('set-cookie'),/HttpOnly/i);assert(!a.headers.getSetCookie().some(x=>/^abyar-session=[^;]/.test(x)));
 assert.equal((await member('/dashboard')).status,307);assert.equal((await member('/api/actions/members.create',create)).status,401);
 assert.equal((await (await member('/api/auth/status')).json()).stage,'password_change');
 assert.equal((await post(member,'channel',{channel:'sms'})).status,400);
 assert.equal((await post(member,'password-change',{password:personal,confirmPassword:next})).status,400);
 assert.equal((await (await post(member,'password-change',{password:personal,confirmPassword:personal})).json()).stage,'complete');
 assert.equal((await member('/dashboard')).status,200);assert.equal((await member('/api/actions/members.create',create)).status,403);
 const profile=await (await member('/profile')).text();assert.match(profile,/تغيير اسم المستخدم/);assert.match(profile,/تغيير كلمة المرور/);assert(!profile.includes(temporary));
 const change=await member('/api/actions/account.change_credentials',{currentPassword:personal,newUsername:'changed.test',newPassword:next,confirmPassword:next});assert.equal(change.status,200);assert.equal((await change.json()).relogin,true);
 assert.equal((await member('/dashboard')).status,307);assert.equal((await post(member,'start',{username:'new.test',password:personal})).status,400);
 assert.equal((await (await post(member,'start',{username:'changed.test',password:next})).json()).stage,'complete');
 assert.equal((await post(member,'logout',{})).status,200);assert.equal((await member('/dashboard')).status,307);
});
test.after(()=>s.stop());
