import test from 'node:test';
import assert from 'node:assert/strict';
import {world,at,code} from './helpers/db.mjs';
import {actions,runAction} from '../src/server/actions.mjs';
import {exportReport} from '../src/server/exports.mjs';
import {previewImport} from '../src/server/imports.mjs';
import {TOTP,Secret} from 'otpauth';
const w=await world(),{act,admin,board,board2,member,other,auth,pg}=w;
const raw=(who,sql,params)=>auth.withMember(who.token,c=>c.query(sql,params));
const reason='سبب تجريبي واضح',evidence='REF-1';
test('every admin/board action denies ordinary members and anonymous callers',async()=>{
 for(const [name,a] of Object.entries(actions)){
  await assert.rejects(runAction(auth,'x'.repeat(43),name,{},w.deps),code('unauthenticated'),name);
  if(!['member','account'].includes(a.role))await assert.rejects(act(member,name),code('forbidden'),name);
  if(a.role==='admin')await assert.rejects(act(board,name),code('forbidden'),name);
 }
 await assert.rejects(act(admin,'__proto__'),code('not_found'));await assert.rejects(act(admin,'nope'),code('not_found'));
});
test('stale sessions need step-up; step-up requires phone and email, not one of them',async()=>{
 await pg.query("UPDATE portal.sessions SET created_at=now()-interval '11 minutes' WHERE member_id=$1",[admin.id]);
 await assert.rejects(act(admin,'members.create',{}),code('reauth_required'));
 assert.equal((await auth.stepUpStart(admin.token)).stage,'phone');assert.equal(await auth.stepUpCheck(admin.token,'999999'),null);
 assert.equal((await auth.stepUpCheck(admin.token,'111111')).stage,'email');await assert.rejects(act(admin,'members.create',{}),code('reauth_required'));
 assert.equal((await auth.stepUpCheck(admin.token,'222222')).stage,'done');await assert.rejects(act(admin,'members.create',{}),code('invalid_input'));
});
let created;
test('create member: validation, duplicates, normalized contact, audit without contact data',async()=>{
 const m={memberNo:'N1',name:'عضو جديد',phone:'٠٥٠٩٩٩٠٠٠١',email:'New@Example.invalid',joinedOn:'2026-01-05',isBoard:false};
 created=(await act(admin,'members.create',m)).id;const r=(await pg.query('SELECT phone,email,is_admin FROM portal.members WHERE id=$1',[created])).rows[0];assert.deepEqual(r,{phone:'+966509990001',email:'new@example.invalid',is_admin:false});
 for(const [patch,c] of [[{},'duplicate_member_no'],[{memberNo:'N2'},'duplicate_phone'],[{memberNo:'N2',phone:'0509990002'},'duplicate_email']])await assert.rejects(act(admin,'members.create',{...m,...patch}),code(c));
 await assert.rejects(act(admin,'members.create',{...m,joinedOn:'2026-02-31'}),e=>!!e.extra.fields.joinedOn);
 const a=(await pg.query("SELECT details::text AS d FROM portal.audit_events WHERE entity_id=$1",[created])).rows;assert.equal(a.length,1);assert(!/0509|example/.test(a[0].d));
});
test('suspension ends live sessions immediately; administrator cannot be suspended or lose board seat',async()=>{
 const s=await w.login(await w.add('للإيقاف'));await act(admin,'members.set_status',{id:s.id,status:'disabled',reason});assert.equal(await auth.member(s.token),null);
 await assert.rejects(act(s,'support.create',{}),code('unauthenticated'));
 await assert.rejects(act(admin,'members.set_status',{id:admin.id,status:'disabled',reason}),code('self_change'));await assert.rejects(act(admin,'members.set_board',{id:admin.id,isBoard:false,reason}),code('admin_board'));
 await assert.rejects(pg.query("UPDATE portal.members SET status='disabled' WHERE is_admin"),/last_admin/);await assert.rejects(pg.query('DELETE FROM portal.members WHERE id=$1',[s.id]),/permanent/);
});
test('board changes revoke sessions and are announced to the board',async()=>{
 const s=await w.login(await w.add('ترقية'));await act(admin,'members.set_board',{id:s.id,isBoard:true,reason});assert.equal(await auth.member(s.token),null);
 assert.equal((await pg.query("SELECT 1 FROM portal.notifications WHERE member_id=$1 AND source_id=$2",[board.id,s.id])).rows.length,1);await act(admin,'members.set_board',{id:s.id,isBoard:false,reason});
});
test('runtime role cannot bypass the service: roles, contacts, factors, forged audit, temp-table shadowing',async()=>{
 for(const sql of ["UPDATE members SET is_admin=true WHERE id=$1","UPDATE members SET is_board=true WHERE id=$1","UPDATE members SET phone='+966500009999' WHERE id=$1","UPDATE members SET status='disabled' WHERE id=$1"])await assert.rejects(raw(member,sql,[member.id]),undefined,sql);
 for(const sql of ["UPDATE members SET email='x@y.zz' WHERE id=$1","UPDATE members SET is_admin=true WHERE id=$1"])await assert.rejects(raw(admin,sql,[other.id]),undefined,sql);
 await assert.rejects(raw(member,"INSERT INTO audit_events(actor_id,action,entity_type) VALUES($1,'forged','x')",[admin.id]));
 await assert.rejects(w.db.tx(c=>c.query("INSERT INTO audit_events(actor_id,action,entity_type) VALUES($1,'poll.published','poll')",[admin.id])));
 await assert.rejects(raw(admin,"UPDATE audit_events SET action='x'"));await assert.rejects(raw(admin,'DELETE FROM audit_events'));
 assert.equal((await raw(member,'SELECT 1 FROM audit_events')).rows.length,0);
 await assert.rejects(raw(member,'CREATE TEMP TABLE members AS SELECT * FROM portal.members'));
});
test('own contact change: proves new channel, needs another person, notifies old address, revokes sessions',async()=>{
 const value='0501234599',r=await act(member,'identity.request_contact',{channel:'phone',value,reason});assert.equal(w.provider.sent.at(-1).to,'+966501234599');
 await assert.rejects(act(member,'identity.request_contact',{channel:'phone',value:'0501234598',reason}),code('request_already_open'));
 await assert.rejects(act(other,'identity.verify_contact',{id:r.id,code:'111111'}),code('not_found'));
 await assert.rejects(act(admin,'identity.decide',{id:r.id,approve:true,note:reason}),code('request_not_open'));
 assert.equal((await act(member,'identity.verify_contact',{id:r.id,code:'000000'})).verified,false);assert.equal((await act(member,'identity.verify_contact',{id:r.id,code:'111111'})).verified,true);
 await assert.rejects(act(board,'identity.decide',{id:r.id,approve:true,note:reason}),code('forbidden'));
 assert.equal((await act(admin,'identity.decide',{id:r.id,approve:true,note:reason})).status,'applied');assert.equal(await auth.member(member.token),null);
 assert.equal((await pg.query('SELECT address_override AS a FROM portal.delivery_jobs')).rows[0].a,member.email);member.phone='+966501234599';await w.login(member);
});
test('administrator own contact change is approved by another board member, never by the administrator',async()=>{
 const r=await act(admin,'identity.request_contact',{channel:'email',value:'admin2@example.invalid',reason});await act(admin,'identity.verify_contact',{id:r.id,code:'222222'});
 await assert.rejects(act(admin,'identity.decide',{id:r.id,approve:true,note:reason}),code('second_person_required'));await act(board,'identity.decide',{id:r.id,approve:false,note:reason});
});
test('MFA reset and on-behalf contact change need an approved policy and a second board member',async()=>{
 const e=await auth.enroll(other.token),t=new TOTP({secret:Secret.fromBase32(e.secret)});assert((await auth.confirmEnrollment(other.token,t.generate({timestamp:Date.now()-30000}))).ok);
 await assert.rejects(act(member,'identity.request_for_member',{memberId:other.id,kind:'totp_reset',reason,evidence}),code('forbidden'));
 const r=await act(admin,'identity.request_for_member',{memberId:other.id,kind:'totp_reset',reason,evidence});
 await assert.rejects(act(admin,'identity.decide',{id:r.id,approve:true,note:reason}),code('second_person_required'));await assert.rejects(act(board,'identity.decide',{id:r.id,approve:true,note:reason}),code('recovery_policy_not_approved'));
 await assert.rejects(raw(admin,'UPDATE members SET totp_secret=NULL,totp_last_step=NULL WHERE id=$1',[other.id]));await assert.rejects(raw(board,"UPDATE identity_requests SET status='applied' WHERE id=$1",[r.id]).then(x=>{if(!(x.rowCount??x.affectedRows))throw Error('no row');}));
 await assert.rejects(act(admin,'settings.set',{key:'policy.identity_recovery',enabled:true,reference:''}),code('invalid_input'));await act(admin,'settings.set',{key:'policy.identity_recovery',enabled:true,reference:'اختبار فقط'});
 assert.equal((await act(board,'identity.decide',{id:r.id,approve:true,note:reason})).status,'applied');await w.login(other);assert.equal((await auth.member(other.token)).totpEnabled,false);
});
test('administrator transfer keeps exactly one administrator and needs an independent approver',async()=>{
 await assert.rejects(act(admin,'identity.transfer_admin',{memberId:member.id,reason,evidence}),code('invalid_transfer'));const r=await act(admin,'identity.transfer_admin',{memberId:board2.id,reason,evidence});
 await assert.rejects(act(board2,'identity.decide',{id:r.id,approve:true,note:reason}),code('second_person_required'));await act(board,'identity.decide',{id:r.id,approve:true,note:reason});
 assert.deepEqual((await pg.query('SELECT id FROM portal.members WHERE is_admin')).rows,[{id:board2.id}]);assert.equal(await auth.member(admin.token),null);await w.login(board2);
 const back=await act(board2,'identity.transfer_admin',{memberId:admin.id,reason,evidence});await act(board,'identity.decide',{id:back.id,approve:true,note:reason});await w.login(admin);await w.login(board2);
});
test('step-up of an enrolled member uses TOTP only and rejects a replayed code',async()=>{
 const s=await w.login(await w.add('مصادقة')),e=await auth.enroll(s.token),t=new TOTP({secret:Secret.fromBase32(e.secret)});await auth.confirmEnrollment(s.token,t.generate({timestamp:Date.now()-30000}));
 await pg.query('DELETE FROM portal.auth_limits');const a=await auth.begin(s.phone);await auth.check(a.token,'222222');await auth.selectChannel(a.token,'sms');await auth.check(a.token,'111111');const now=t.generate();const done=await auth.check(a.token,now);assert.equal(done.stage,'complete');
 assert.equal((await auth.stepUpStart(done.token)).stage,'totp');assert.equal(await auth.stepUpCheck(done.token,now),null);
});
test('member import: preview reports row errors, commit is atomic, single use and admin-only',async()=>{
 const head='رقم العضوية,الاسم,الجوال,البريد الإلكتروني,تاريخ الانضمام,عضو مجلس\n',csv=t=>Buffer.from(head+t);
 await assert.rejects(previewImport(auth,board.token,'members',csv(''),'a.csv'),code('forbidden'));await assert.rejects(previewImport(auth,admin.token,'members',Buffer.from('a,b\n1,2'),'a.csv'),code('import_format'));
 const bad=await previewImport(auth,admin.token,'members',csv('I1,مستورد,0507770001,i1@example.invalid,2026-01-01,لا\nI1,مكرر,123,i2@example.invalid,2026-01-01,لا\nI3,موجود,0509990001,i3@example.invalid,2026-01-01,نعم\n'),'a.csv');
 assert.equal(bad.errors,2);await assert.rejects(act(admin,'imports.commit',{id:bad.id}),code('import_expired'));
 const good=await previewImport(auth,admin.token,'members',csv('I1,مستورد,0507770001,i1@example.invalid,2026-01-01,لا\nI2,"مستورد, ثان",0507770002,i2@example.invalid,2026-01-01,لا\n'),'a.csv');assert.equal(good.errors,0);
 await pg.query("INSERT INTO portal.members(member_no,name,phone,email) VALUES('X','x','+966507770002','x@example.invalid')");await assert.rejects(act(admin,'imports.commit',{id:good.id}),code('duplicate_phone'));
 assert.equal((await pg.query("SELECT 1 FROM portal.members WHERE member_no='I1'")).rows.length,0,'no partial import');
 const again=await previewImport(auth,admin.token,'members',csv('I1,مستورد,0507770001,i1@example.invalid,2026-01-01,لا\n'),'a.csv');assert.equal((await act(admin,'imports.commit',{id:again.id})).rows,1);await assert.rejects(act(admin,'imports.commit',{id:again.id}),code('import_expired'));
});
test('ledger: exact SAR, no negative balance, correction reverses once, history immutable, isolation',async()=>{
 const e={memberId:member.id,kind:'contribution',quantity:'10',amount:'1000.10',effectiveOn:'2026-01-01',reason,reference:'R1'};
 const id=(await act(admin,'shares.record',e)).id;await act(admin,'shares.record',{...e,quantity:'0',amount:'0.20',reference:'R2'});
 const sum=async()=>(await raw(member,'SELECT sum(quantity_delta)::text AS q,sum(amount_sar)::text AS a FROM share_entries')).rows[0];assert.deepEqual(await sum(),{q:'10',a:'1000.30'});
 await assert.rejects(act(admin,'shares.record',{...e,quantity:'-1'}),code('negative_contribution'));await assert.rejects(act(admin,'shares.record',{...e,kind:'adjustment',quantity:'-11',amount:'0'}),code('negative_balance'));
 await assert.rejects(act(admin,'shares.record',{...e,amount:'1.005'}),code('invalid_input'));await assert.rejects(act(admin,'shares.record',{...e,quantity:'0',amount:'0'}),code('empty_entry'));await assert.rejects(act(admin,'shares.record',{...e,effectiveOn:'2099-01-01'}),code('future_entry'));
 await act(admin,'shares.correct',{id,reason,reference:'C1'});assert.deepEqual(await sum(),{q:'0',a:'0.20'});await assert.rejects(act(admin,'shares.correct',{id,reason,reference:'C2'}));
 await assert.rejects(pg.query('UPDATE portal.share_entries SET amount_sar=1 WHERE id=$1',[id]),/immutable/);await assert.rejects(raw(member,"INSERT INTO share_entries(member_id,quantity_delta,amount_sar,effective_at,reason,reference,actor_id) VALUES($1,5,5,now(),'x','x',$1)",[member.id]));
 assert.equal((await raw(other,'SELECT 1 FROM share_entries WHERE member_id=$1',[member.id])).rows.length,0);
 const p=await previewImport(auth,admin.token,'shares',Buffer.from('رقم العضوية,النوع,عدد الأسهم,المبلغ,تاريخ الحركة,البيان,المرجع\nT004,مساهمة,5,"1,500.50",2026-02-01,دفعة,I-1\nT004,تسوية,-6,0,2026-02-02,خصم,I-2\n'),'s.csv');assert.equal(p.errors,1);assert.match(p.rows[1].errors[0],/سالب/);
});
test('exports: admin with fresh proof only, logged, spreadsheet formulas neutralized',async()=>{
 await pg.query("UPDATE portal.members SET name='=HYPERLINK(1)' WHERE id=$1",[created]);await assert.rejects(exportReport(auth,board.token,'members'),code('forbidden'));await assert.rejects(exportReport(auth,admin.token,'constructor'),code('not_found'));
 const {csv}=await exportReport(auth,admin.token,'members');assert(csv.includes("'=HYPERLINK(1)"));assert(!csv.includes('totp'));assert.equal((await pg.query("SELECT kind FROM portal.exports")).rows[0].kind,'members');
});
test('sessions can be listed by owner only and revoked by public id',async()=>{
 const a=(await pg.query('SELECT public_id FROM portal.sessions WHERE member_id=$1 AND revoked_at IS NULL',[member.id])).rows[0].public_id;await assert.rejects(act(other,'sessions.revoke',{id:a}),code('not_found'));await act(member,'sessions.revoke',{id:a});assert.equal(await auth.member(member.token),null);await w.login(member);
});
test('per-address and daily delivery budgets stop OTP abuse without revealing it',async()=>{
 await pg.query('DELETE FROM portal.auth_limits');for(let i=0;i<10;i++)assert((await auth.begin('+96655000'+String(1000+i),{ip:'203.0.113.9'})).ok);assert.equal((await auth.begin('+966550002000',{ip:'203.0.113.9'})).ok,false);
 await pg.query('DELETE FROM portal.auth_limits');const {createAuth}=await import('../src/server/auth.mjs');const capped=createAuth({db:w.db,provider:w.provider,key:w.key,emailDailyLimit:1});await capped.begin(other.phone);const n=w.provider.sent.length;assert((await capped.begin(board.phone)).ok);assert.equal(w.provider.sent.length,n);
});
test('exhausted attempts raise an auditable security alert',async()=>{
 await pg.query('DELETE FROM portal.auth_limits');const a=await auth.begin(other.phone);for(let i=0;i<5;i++)await auth.check(a.token,'000000');assert.equal((await pg.query("SELECT 1 FROM portal.audit_events WHERE action='login.locked' AND actor_id=$1",[other.id])).rows.length,1);assert(w.events.some(e=>e[0]==='auth.flow_locked'));
});
test('security log carries no contact details or codes',()=>{const t=JSON.stringify(w.events);assert(!/\+966|@example|111111|222222/.test(t));});
test.after(()=>w.close());
