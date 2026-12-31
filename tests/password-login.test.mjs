import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {testDb,code} from './helpers/db.mjs';
import {createAuth,hash} from '../src/server/auth.mjs';
import {runAction} from '../src/server/actions.mjs';
import {hashPassword,verifyPassword,normalizeUsername} from '../src/server/passwords.mjs';
import {config} from '../src/server/config.mjs';
import {newTotp,encryptSecret} from '../src/server/totp.mjs';
import * as OTPAuth from 'otpauth';
const initial='Synthetic-first-78#password',personal='Local-private-97#passphrase',changed='Better-private-58#passphrase';
test('password mode is explicit; no verification credentials needed; invalid mode and production gate remain closed',()=>{
 const env={NODE_ENV:'production',APP_STAGE:'staging',APP_ORIGIN:'http://localhost:3000',TOTP_ENCRYPTION_KEY:randomBytes(32).toString('base64')};
 assert.equal(config({...env,AUTH_MODE:'password'}).authMode,'password');
 assert.throws(()=>config(env),/separate Verify/);
 assert.throws(()=>config({...env,AUTH_MODE:'unknown'}),/AUTH_MODE/);
 assert.throws(()=>config({...env,AUTH_MODE:'password',APP_STAGE:''}),/production approval/i);
});
test('random salt, case-insensitive username, timing-safe verifier and no plaintext storage',async()=>{
 const a=await hashPassword(initial),b=await hashPassword(initial);
 assert.notEqual(a,b);assert(!a.includes(initial));assert(await verifyPassword(initial,a));assert.equal(await verifyPassword(changed,a),false);assert.equal(await verifyPassword(initial,null),false);assert.equal(normalizeUsername(' Example.User '),'example.user');
});
test('temporary password, own credential edits, role checks, modes, reauthentication, expiration, and provider isolation',async()=>{
 const w=await testDb(),key=randomBytes(32),calls=[],provider={async send(){calls.push('send');throw Error('never');},async check(){calls.push('check');throw Error('never');}};
 const auth=createAuth({db:w.db,key,provider,authMode:'password'}),otp=createAuth({db:w.db,key,provider}),deps={provider,authMode:'password'};
 const act=(token,name,body)=>runAction(auth,token,name,body,deps);
 const query=(sql,p)=>w.pg.query(sql,p),digest=await hashPassword(initial);
 const admin=(await query("INSERT INTO portal.members(member_no,name,phone,email,is_board,is_admin,username,password_hash) VALUES('ADMIN','Synthetic admin','+966500000001','admin@example.invalid',true,true,'admin', $1) RETURNING id",[digest])).rows[0].id;
 const body={memberNo:'SYN-2',name:'Synthetic member',phone:'+966500000002',email:'member@example.invalid',joinedOn:'2026-01-01',isBoard:false,username:'Member.One',temporaryPassword:initial};
 try{
  const a=await auth.beginPassword('ADMIN',initial);assert.equal(a.stage,'complete');assert.equal((await auth.member(a.token)).id,admin);
  assert.equal(await otp.member(a.token),null);
  assert.equal((await auth.begin(body.phone)).ok,false);assert.equal(await auth.selectChannel(a.token,'sms'),null);
  const {id}=await act(a.token,'members.create',body);
  const row=(await query('SELECT username,password_hash,password_temp_expires_at FROM portal.members WHERE id=$1',[id])).rows[0];assert.equal(row.username,'member.one');assert(row.password_temp_expires_at);assert.notEqual(row.password_hash,initial);
  await assert.rejects(act(a.token,'members.create',{...body,memberNo:'SYN-3',phone:'+966500000003',email:'other@example.invalid'}),code('duplicate_username'));
  await assert.rejects(act(a.token,'members.provision_credentials',{id,username:'new.name',temporaryPassword:initial}),code('credentials_already_issued'));
  const f=await auth.beginPassword('MEMBER.ONE',initial);assert.equal(f.stage,'password_change');assert.equal(f.token,undefined);assert.equal(await auth.member(f.flowToken),null);
  assert.equal(await otp.stage(f.flowToken),null);assert.equal(await otp.check(f.flowToken,'111111'),null);assert.equal(await auth.check(f.flowToken,'111111'),null);
  assert.equal(await auth.changeTemporaryPassword(f.flowToken,initial),null);
  const s=await auth.changeTemporaryPassword(f.flowToken,personal);assert.equal(s.stage,'complete');assert.equal((await auth.member(s.token)).id,id);assert.equal(await auth.changeTemporaryPassword(f.flowToken,changed),null);
  assert.equal(await auth.beginPassword('member.one',initial),null);
  const second=await auth.beginPassword('member.one',personal);assert.equal(second.stage,'complete');
  await assert.rejects(act(s.token,'members.create',{...body}),code('forbidden'));
  await assert.rejects(act(s.token,'members.provision_credentials',{id:admin,username:'admin.new',temporaryPassword:initial}),code('forbidden'));
  await assert.rejects(act(s.token,'identity.request_contact',{channel:'email',value:'new@example.invalid',reason:'synthetic change'}),code('verification_deferred'));
  await assert.rejects(act(s.token,'account.change_credentials',{currentPassword:initial,newUsername:'rename'}),code('password_verification_failed'));
  await assert.rejects(act(s.token,'account.change_credentials',{currentPassword:personal,newUsername:'admin'}),code('duplicate_username'));
  await query("UPDATE portal.sessions SET created_at=now()-interval '11 minutes' WHERE token_hash=$1",[hash(s.token)]);
  assert.equal((await auth.stepUpStart(s.token)).stage,'password');
  assert.equal(await auth.stepUpCheck(s.token,undefined,{password:initial}),null);
  assert.equal((await auth.stepUpCheck(s.token,undefined,{password:personal})).stage,'done');
  const edit=await act(s.token,'account.change_credentials',{currentPassword:personal,newUsername:'Renamed',newPassword:changed,confirmPassword:changed,id:admin});assert(edit.relogin);
  assert.equal(await auth.member(s.token),null);assert.equal(await auth.member(second.token),null);
  assert.equal(await auth.beginPassword('member.one',changed),null);
  assert.equal(await auth.beginPassword('renamed',personal),null);
  const after=await auth.beginPassword('renamed',changed);assert.equal((await auth.member(after.token)).id,id);
  assert.deepEqual((await query('SELECT username FROM portal.members WHERE id=$1',[admin])).rows[0],{username:'admin'});
  await assert.rejects(w.db.tx(c=>c.query('UPDATE members SET username=$1 WHERE id=$2',['forged',id])));
  await assert.rejects(w.db.tx(async c=>{await c.query("SELECT set_config('portal.actor_id',$1,true)",[id]);await c.query('SELECT rotate_login_credentials($1,$2,$3)',[admin,'forged',digest]);}));
  const third=await act(a.token,'members.create',{...body,memberNo:'SYN-4',phone:'+966500000004',email:'expired@example.invalid',username:'expired'});
  await query("UPDATE portal.members SET password_temp_expires_at=now()-interval '1 day' WHERE id=$1",[third.id]);
  assert.equal(await auth.beginPassword('expired',initial),null);
  await act(a.token,'members.set_status',{id,status:'disabled',reason:'synthetic suspension'});
  assert.equal(await auth.member(after.token),null);assert.equal(await auth.beginPassword('renamed',changed),null);
  const existing=(await query("INSERT INTO portal.members(member_no,name,phone,email) VALUES('EXISTING','Synthetic existing','+966500000005','existing@example.invalid') RETURNING id")).rows[0];
  assert.equal(await auth.beginPassword('existing.member',initial),null);
  await act(a.token,'members.provision_credentials',{id:existing.id,username:'existing.member',temporaryPassword:initial});
  const partial=await auth.beginPassword('existing.member',initial);assert.equal(partial.stage,'password_change');
  assert.equal((await auth.changeTemporaryPassword(partial.flowToken,personal)).stage,'complete');
  await assert.rejects(act(a.token,'members.provision_credentials',{id:existing.id,username:'override',temporaryPassword:initial}),code('credentials_already_issued'));
  assert.equal(calls.length,0);
 }finally{await w.close();}
});
test('enrolled TOTP must be completed before forced password rotation; replay and mode crossing denied',async()=>{
 const w=await testDb(),key=randomBytes(32),provider={async send(){throw Error('unexpected');},async check(){throw Error('unexpected');}},auth=createAuth({db:w.db,key,provider,authMode:'password'});
 try{
  const digest=await hashPassword(initial),m=(await w.pg.query("INSERT INTO portal.members(member_no,name,phone,email,username,password_hash,password_temp_expires_at) VALUES('TOTP','Synthetic TOTP','+966500000001','totp@example.invalid','totp.user',$1,now()+interval '7 days') RETURNING id",[digest])).rows[0];
  const t=newTotp('TOTP'),generator=new OTPAuth.TOTP({secret:OTPAuth.Secret.fromBase32(t.secret),digits:6,period:30});
  await w.pg.query('UPDATE portal.members SET totp_secret=$2,totp_last_step=0 WHERE id=$1',[m.id,encryptSecret(t.secret,key,m.id)]);
  const f=await auth.beginPassword('totp.user',initial);assert.equal(f.stage,'totp');assert.equal(await auth.changeTemporaryPassword(f.flowToken,personal),null);
  assert.equal((await auth.check(f.flowToken,generator.generate())).stage,'password_change');
  assert.equal(await auth.member(f.flowToken),null);
  const s=await auth.changeTemporaryPassword(f.flowToken,personal);assert.equal((await auth.member(s.token)).id,m.id);
  const f2=await auth.beginPassword('totp.user',personal);assert.equal(f2.stage,'totp');assert.equal(await auth.check(f2.flowToken,generator.generate()),null);
  assert.equal((await auth.stepUpStart(s.token)).stage,'totp');assert.equal(await auth.stepUpCheck(s.token,undefined,{password:personal}),null);
 }finally{await w.close();}
});
