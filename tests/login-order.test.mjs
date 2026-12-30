import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {testDb,fakeProvider} from './helpers/db.mjs';
import {createAuth,hash} from '../src/server/auth.mjs';
const env=await testDb(),{pg,db}=env,provider=fakeProvider(),key=randomBytes(32);
const auth=createAuth({db,provider,key});
const member=(await pg.query("INSERT INTO portal.members(member_no,name,phone,email) VALUES('ORDER','Synthetic','+966500000099','order@example.invalid') RETURNING *")).rows[0];
const start=async()=>{await pg.query('DELETE FROM portal.auth_limits');return auth.begin(member.phone);};
test('unapproved WhatsApp, unknown channel, premature selection and decoy all fail closed',async()=>{
 const f=await start();assert.equal(await auth.selectChannel(f.token,'sms'),null);
 assert.equal((await auth.check(f.token,'222222')).stage,'channel');
 const n=provider.sent.length;
 for(const ch of ['whatsapp','email',{},null])assert.equal(await auth.selectChannel(f.token,ch),null);
 assert.equal(provider.sent.length,n);assert.equal(await auth.stage(f.token),'channel');
 const decoy=await auth.begin('+966500000098');assert.equal(decoy.stage,'email');
 assert.equal(await auth.check(decoy.token,'222222'),null);assert.equal(await auth.selectChannel(decoy.token,'sms'),null);
});
test('expired, superseded and revoked identity cannot select a channel',async()=>{
 const f=await start();await auth.check(f.token,'222222');
 const g=await auth.begin(member.phone);assert.equal(await auth.selectChannel(f.token,'sms'),null);
 await auth.check(g.token,'222222');await pg.query("UPDATE portal.login_flows SET expires_at=now()-interval '1 second' WHERE token_hash=$1",[hash(g.token)]);
 assert.equal(await auth.selectChannel(g.token,'sms'),null);
 const h=await start();await auth.check(h.token,'222222');await pg.query('UPDATE portal.members SET auth_version=auth_version+1 WHERE id=$1',[member.id]);
 assert.equal(await auth.selectChannel(h.token,'sms'),null);
});
test('delivery budget and failed phone provider cannot produce a session or switch channel',async()=>{
 const limited=createAuth({db,provider,key,smsDailyLimit:1});
 await pg.query('DELETE FROM portal.auth_limits');
 const f=await limited.begin(member.phone);await limited.check(f.token,'222222');
 await pg.query("INSERT INTO portal.auth_limits(bucket,window_start,hits) VALUES('global:sms-day',now(),1)");
 assert.equal(await limited.selectChannel(f.token,'sms'),null);assert.equal(await limited.member(f.token),null);
 const broken=createAuth({db,key,provider:{send:async(kind,to)=>kind==='email'?provider.send(kind,to):null,check:(...args)=>provider.check(...args)}});
 await pg.query('DELETE FROM portal.auth_limits');
 const g=await broken.begin(member.phone);await broken.check(g.token,'222222');assert.equal((await broken.selectChannel(g.token,'sms')).stage,'phone');
 assert.equal(await broken.selectChannel(g.token,'sms'),null);assert.equal(await broken.check(g.token,'111111'),null);assert.equal(await broken.member(g.token),null);
});
test('email quota commits before send and does not permit phone selection',async()=>{
 await pg.query('DELETE FROM portal.auth_limits');
 const limited=createAuth({db,provider,key,emailDailyLimit:1});
 const f=await limited.begin(member.phone);assert.equal(f.stage,'email');
 const n=provider.sent.length;
 const blocked=await limited.begin(member.phone);assert.equal(blocked.stage,'email');
 assert.equal(provider.sent.length,n);assert.equal(await limited.check(blocked.token,'222222'),null);
 assert.equal(await limited.selectChannel(blocked.token,'sms'),null);
});
test('concurrent channel choices reserve exactly one delivery', {skip:!env.real&&'requires real PostgreSQL'},async()=>{
 const a=createAuth({db,provider,key,phoneChannels:['sms','whatsapp']});
 const f=await start();await auth.check(f.token,'222222');const n=provider.sent.length;
 const results=await Promise.all([a.selectChannel(f.token,'sms'),a.selectChannel(f.token,'whatsapp')]);
 assert.equal(results.filter(Boolean).length,1);assert.equal(provider.sent.length,n+1);
});
test.after(()=>env.close());
