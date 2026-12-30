// Optimized server + disposable real PostgreSQL; all Twilio calls intercepted by the harness.
import assert from 'node:assert/strict';
import test from 'node:test';
import {start} from './harness.mjs';
const s=await start(),{url,w}=s;
test('email-first HTTP contract, channel gating, CSRF, partial-session denial and logout',async()=>{
 let flow='',session='';
 const req=(path,body,origin=url)=>fetch(url+path,{
  method:body===undefined?'GET':'POST',headers:{Cookie:[flow,session].filter(Boolean).join('; '),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'
 });
 const post=async(action,body)=>{const r=await req('/api/auth/'+action,body);for(const cookie of r.headers.getSetCookie()){const pair=cookie.split(';')[0];if(pair.startsWith('abyar-flow='))flow=pair;if(pair.startsWith('abyar-session='))session=pair;}return {r,data:await r.json()};};
 const stage=async()=>(await (await req('/api/auth/status')).json()).stage;
 const waitSid=async(column)=>{for(let i=0;i<100;i++){const r=await w.pg.query('SELECT '+column+' AS sid FROM portal.login_flows WHERE member_id=$1 ORDER BY created_at DESC LIMIT 1',[w.board2.id]);if(r.rows[0]?.sid)return;await new Promise(r=>setTimeout(r,50));}throw Error('Synthetic SID not recorded');};
 const partial=async()=>{assert.equal((await req('/dashboard')).status,307);assert(!session);};
 await w.pg.query('DELETE FROM portal.auth_limits');
 assert.equal((await req('/api/auth/start',{phone:w.board2.phone},'https://invalid.example')).status,403);
 const a=await post('start',{phone:w.board2.phone});assert.equal(a.data.stage,'email');assert.match(a.r.headers.get('set-cookie'),/HttpOnly/i);await partial();
 assert.equal((await post('channel',{channel:'sms'})).r.status,400);await waitSid('email_sid');assert.equal((await post('check',{code:'111111'})).r.status,400);
 const b=await post('check',{code:'222222'});assert.equal(b.data.stage,'channel');const both=process.env.E2E_WHATSAPP_APPROVED==='true';
 assert.deepEqual(b.data.channels,both?['sms','whatsapp']:['sms']);assert.equal(await stage(),'channel');await partial();
 assert.equal((await post('channel',{channel:'email'})).r.status,400);
 if(!both)assert.equal((await post('channel',{channel:'whatsapp'})).r.status,400);
 const chosen=both?'whatsapp':'sms';assert.equal((await post('channel',{channel:chosen})).data.stage,'phone');assert.equal(await stage(),'phone');
 assert.equal((await post('channel',{channel:both?'sms':'whatsapp'})).r.status,400);
 await waitSid('phone_sid');await partial();
 assert.equal((await post('check',{code:'222222'})).r.status,400);
 const complete=await post('check',{code:'111111'});assert.equal(complete.data.stage,'complete');assert.match(complete.r.headers.get('set-cookie'),/HttpOnly/i);
 assert.equal((await req('/dashboard')).status,200);assert.equal(await stage(),'complete');
 assert.equal((await post('logout',{})).data.stage,'start');assert.equal((await req('/dashboard')).status,307);
});
test.after(()=>s.stop());
