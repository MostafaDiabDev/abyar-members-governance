import test from 'node:test';
import assert from 'node:assert/strict';
import {start} from './harness.mjs';
import {hashPassword} from '../../src/server/passwords.mjs';
import * as OTPAuth from 'otpauth';
const s=await start({authMode:'password',empty:true}),{url,w}=s;
const client=()=>{const cookies=new Map();return async(path,body)=>{
 const r=await fetch(url+path,{method:body===undefined?'GET':'POST',redirect:'manual',headers:{cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),...(body===undefined?{}:{Origin:url,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
 for(const c of r.headers.getSetCookie()){const [pair]=c.split(';'),i=pair.indexOf('='),k=pair.slice(0,i),v=pair.slice(i+1);if(v)cookies.set(k,v);else cookies.delete(k);}
 return r;
};};
test('technical operator HTTP onboarding, TOTP, first director, protected pages and no member identity',async()=>{
 const temp='Synthetic-First#786pass',personal='Private-synthetic#928pass',dirTemp='Synthetic-client#362pass';
 const {id}= (await w.pg.query("INSERT INTO portal.members(name,email,status,username,password_hash,password_temp_expires_at) VALUES('Synthetic technician','tech@example.invalid','technical','technical.test',$1,now()+interval '7 days') RETURNING id",[await hashPassword(temp)])).rows[0];
 const t=client(),d=client(),post=(c,a,b)=>c('/api/auth/'+a,b);
 assert.equal((await (await post(t,'start',{username:'technical.test',password:temp})).json()).stage,'password_change');
 assert.equal((await t('/technical')).status,307);
 assert.equal((await (await post(t,'password-change',{password:personal,confirmPassword:personal})).json()).stage,'complete');
 const landing=await t('/dashboard');assert.match(landing.headers.get('location')||await landing.text(),/NEXT_REDIRECT[^<]*technical|http-equiv="refresh"[^>]*technical|^\/technical$/);
 assert.match(await (await t('/technical')).text(),/فعّل تطبيق المصادقة/);
 assert.match(await (await t('/profile')).text(),/تغيير البريد الإلكتروني/);
 for(const path of ['/admin','/admin/members','/polls','/portfolio','/documents','/search']){const r=await t(path);assert([404,200].includes(r.status),path);assert.match(await r.text(),/الصفحة غير متاحة|NEXT_HTTP_ERROR_FALLBACK;404/,path);}
 const body={memberNo:'SYN-DIR',name:'Synthetic director',phone:'+966500000001',email:'director@example.invalid',joinedOn:'2026-01-01',username:'director.test',temporaryPassword:dirTemp};
 assert.equal((await t('/api/actions/technical.create_director',body)).status,403);
 const {secret}=await (await post(t,'enroll',{})).json(),gen=new OTPAuth.TOTP({secret:OTPAuth.Secret.fromBase32(secret),digits:6,period:30});
 assert.equal((await post(t,'confirm-enrollment',{code:gen.generate()})).status,200);
 await w.pg.query('UPDATE portal.members SET totp_last_step=0 WHERE id=$1',[id]); // synthetic fixture only
 assert.equal((await (await post(t,'start',{username:'technical.test',password:personal})).json()).stage,'totp');
 assert.equal((await (await post(t,'check',{code:gen.generate()})).json()).stage,'complete');
 assert.match(await (await t('/technical')).text(),/إضافة المدير العام/);
 assert.equal((await t('/api/actions/technical.create_director',body)).status,200);
 assert.equal((await t('/api/actions/technical.create_director',body)).status,409);
 assert.match(await (await t('/technical')).text(),/اكتمل إعداد المدير العام/);
 assert.equal((await t('/api/exports/members',{})).status,403);
 assert.equal((await (await post(d,'start',{username:'director.test',password:dirTemp})).json()).stage,'password_change');
 const pw='Unique-personal#742pass';
 assert.equal((await (await post(d,'password-change',{password:pw,confirmPassword:pw})).json()).stage,'complete');
 const members=await (await d('/admin/members')).text();assert.match(members,/Synthetic director/);assert(!members.includes('tech@example.invalid'));
 const blocked=await d('/technical');assert([404,200].includes(blocked.status));assert.match(await blocked.text(),/الصفحة غير متاحة|NEXT_HTTP_ERROR_FALLBACK;404/);
});
test.after(()=>s.stop());
