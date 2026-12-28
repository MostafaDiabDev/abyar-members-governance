import test from 'node:test';
import assert from 'node:assert/strict';
import {world,at,code} from './helpers/db.mjs';
import {currentDisclosures} from '../src/server/modules/disclosures.mjs';
import {exportReport} from '../src/server/exports.mjs';
const w=await world(),{auth,admin,member,board,other,act,pg}=w;
const raw=(who,sql,params=[])=>auth.withMember(who.token,c=>c.query(sql,params));
const current=who=>auth.withMember(who.token,c=>currentDisclosures(c,who.id));
const policy=(key,enabled)=>act(admin,'settings.set',{key,enabled,reference:'SYNTHETIC-APPROVAL'});
const sample={memberId:member.id,kind:'valuation',effectiveOn:'2026-01-01',amount:'1234.5678',reference:'OWN-SYNTHETIC'};
const record=(patch={})=>act(admin,'disclosures.record',{...sample,...patch});
test('disclosures: no policy or invented data; admin fresh only, exact numeric fields',async()=>{
 assert.deepEqual(await current(member),[]);
 await assert.rejects(record(),code('policy_disabled'));
 await assert.rejects(act(member,'disclosures.record',sample),code('forbidden'));
 await assert.rejects(act(board,'settings.set',{key:'policy.portfolio_disclosure',enabled:true,reference:'fake'}),code('forbidden'));
 await policy('policy.portfolio_disclosure',true);
 await assert.rejects(record({kind:'ownership',amount:'100.0001'}),code('invalid_input'));
 await assert.rejects(record({amount:'1e2'}),code('invalid_input'));
 await assert.rejects(record({kind:'dividend',amount:'5.999',periodYear:2026}),code('invalid_input'));
 await assert.rejects(record({kind:'dividend',amount:'5'}),code('invalid_input'));
 await assert.rejects(record({periodYear:2026}),code('invalid_input'));
 await assert.rejects(record({amount:'-1'}),code('invalid_input'));
 const p=await record();
 assert.equal((await current(member))[0].amount,'1234.5678');
 await assert.rejects(record(),code('conflict'));
 const s=await record({memberId:other.id,kind:'dividend',amount:'99.01',periodYear:2026,reference:'OTHER-PRIVATE'});
 assert.equal((await raw(member,'SELECT id FROM portfolio_disclosures')).rows.length,1);
 assert.equal((await raw(board,'SELECT id FROM portfolio_disclosures')).rows.length,0);
 assert.equal((await raw(admin,'SELECT id FROM portfolio_disclosures')).rows.length,2);
 await assert.rejects(raw(member,`INSERT INTO portfolio_disclosures(member_id,kind,effective_on,amount,reference,actor_id)
 VALUES($1,'ownership','2026-01-02',10,'forged',$1)`,[member.id]));
 await assert.rejects(raw(admin,`INSERT INTO portfolio_disclosures(member_id,kind,effective_on,amount,reference,actor_id,supersedes_id)
 VALUES($1,'valuation','2026-01-01',1,'wrong subject',$2,$3)`,[other.id,admin.id,p.id]),/invalid_disclosure_revision/);
 await assert.rejects(raw(admin,`INSERT INTO portfolio_disclosures(member_id,kind,effective_on,amount,reference,actor_id)
 VALUES($1,'ownership','2026-01-02',101,'out of range',$2)`,[member.id,admin.id]));
 assert.equal((await raw(member,'SELECT id FROM portfolio_disclosures WHERE id=$1',[s.id])).rows.length,0);
});
test('revision and withdrawal are append-only; duplicate branches rejected; policy off hides all member records',async()=>{
 const p=(await current(member))[0];
 await assert.rejects(act(other,'disclosures.revise',{id:p.id,amount:'2',reference:'forged'}),code('forbidden'));
 const revised=await act(admin,'disclosures.revise',{id:p.id,amount:'100.0001',reference:'SYNTHETIC-REVISED'});
 assert.equal((await current(member))[0].amount,'100.0001');
 await assert.rejects(act(admin,'disclosures.revise',{id:p.id,amount:'7',reference:'duplicate'}),code('already_corrected'));
 await assert.rejects(raw(admin,'UPDATE portfolio_disclosures SET amount=1 WHERE id=$1',[p.id]));
 await assert.rejects(pg.query('DELETE FROM portal.portfolio_disclosures WHERE id=$1',[p.id]),/immutable/);
 await act(admin,'disclosures.revise',{id:revised.id,withdrawn:true,reference:'SYNTHETIC-WITHDRAWN'});
 assert.deepEqual(await current(member),[]);
 await record({kind:'ownership',amount:'12.3456',reference:'OWN-PCT'});
 await policy('policy.portfolio_disclosure',false);
 assert.deepEqual(await current(member),[]);
 assert.equal((await raw(member,'SELECT id FROM portfolio_disclosures')).rows.length,0);
 assert((await raw(admin,'SELECT id FROM portfolio_disclosures')).rows.length>=5);
 await assert.rejects(record({effectiveOn:'2026-02-01'}),code('policy_disabled'));
 // Legacy placeholders are closed, not alternate disclosure paths.
 await assert.rejects(raw(member,'SELECT * FROM dividends'));
 await assert.rejects(raw(member,'SELECT * FROM valuations'));
 await policy('policy.portfolio_disclosure',true);
});
test('member statement export is self-scoped, fresh and audited; disabled policy omits disclosures',async()=>{
 await act(admin,'shares.record',{memberId:member.id,kind:'contribution',quantity:'2',amount:'42.01',effectiveOn:'2026-01-01',reason:'test',reference:'OWN-LEDGER'});
 await act(admin,'shares.record',{memberId:other.id,kind:'contribution',quantity:'5',amount:'951.99',effectiveOn:'2026-01-01',reason:'test',reference:'OTHER-LEDGER'});
 const r=await exportReport(auth,member.token,'portfolio');
 assert.match(r.csv,/OWN-LEDGER/);assert.match(r.csv,/OWN-PCT/);assert.doesNotMatch(r.csv,/OTHER-|SYNTHETIC-WITHDRAWN/);
 assert.equal(r.filename,'abyar-my-portfolio.csv');
 await assert.rejects(exportReport(auth,member.token,'portfolio',other.id),code('invalid_input'));
 await assert.rejects(exportReport(auth,member.token,'shares'),code('forbidden'));
 await policy('policy.portfolio_disclosure',false);
 assert.doesNotMatch((await exportReport(auth,member.token,'portfolio')).csv,/OWN-PCT/);
 await policy('policy.portfolio_disclosure',true);
 assert((await pg.query("SELECT 1 FROM portal.audit_events WHERE actor_id=$1 AND action='export.created' AND entity_type='portfolio'",[member.id])).rows.length>=2);
});
test('calendar: opt-in gate, own future invitations only, no private details in file',async()=>{
 const base={title:'PRIVATE-BOARD-TITLE',description:'PRIVATE-DESCRIPTION',kind:'board',audience:'board',startsAt:at(60),endsAt:at(120),location:'PRIVATE-LOCATION',onlineUrl:'https://example.invalid/private',agenda:'PRIVATE-AGENDA'};
 const {id}=await act(admin,'meetings.save',base);await act(admin,'meetings.schedule',{id});
 await assert.rejects(exportReport(auth,board.token,'calendar',id),code('policy_disabled'));
 await policy('policy.calendar_export',true);
 await assert.rejects(exportReport(auth,member.token,'calendar',id),code('not_found'));
 const r=await exportReport(auth,board.token,'calendar',id);
 assert.equal(r.contentType,'text/calendar; charset=utf-8');assert.match(r.csv,/BEGIN:VCALENDAR\r\n/);assert.match(r.csv,/CLASS:PRIVATE/);assert.match(r.csv,/SEQUENCE:0/);assert.doesNotMatch(r.csv,/PRIVATE-|example.invalid|@example/);
 await act(admin,'meetings.reschedule',{id,startsAt:at(90),endsAt:at(150),location:'new',reason:'synthetic reschedule'});
 const updated=await exportReport(auth,board.token,'calendar',id);assert.match(updated.csv,/SEQUENCE:1/);assert.equal(updated.csv.match(/UID:[^\r]+/)[0],r.csv.match(/UID:[^\r]+/)[0]);
 await act(admin,'meetings.cancel',{id,reason:'synthetic cancellation'});
 await assert.rejects(exportReport(auth,board.token,'calendar',id),code('not_found'));
 const draft=(await act(admin,'meetings.save',{...base,kind:'assembly',audience:'all'})).id;
 await assert.rejects(exportReport(auth,admin.token,'calendar',draft),code('not_found'));
 await assert.rejects(exportReport(auth,'invalid','calendar',id),code('unauthenticated'));
 await policy('policy.calendar_export',false);
});
test('concurrent revisions of the same disclosure cannot fork history',{skip:!process.env.TEST_PG_URL&&'requires real PostgreSQL'},async()=>{
 const {id}=await record({kind:'nominal',effectiveOn:'2026-04-01',amount:'1.11'});
 const outcomes=await Promise.allSettled(['3.33','4.44'].map(amount=>act(admin,'disclosures.revise',{id,amount,reference:'SYNTHETIC-RACE'})));
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(outcomes.filter(x=>x.status==='rejected'&&x.reason.code==='already_corrected').length,1);
 assert.equal((await pg.query('SELECT id FROM portal.portfolio_disclosures WHERE supersedes_id=$1',[id])).rows.length,1);
});
test('disclosures and exports require recent identity verification',async()=>{
 await pg.query("UPDATE portal.sessions SET created_at=now()-interval '11 minutes',reauth_at=NULL WHERE member_id IN ($1,$2)",[admin.id,member.id]);
 await assert.rejects(record(),code('reauth_required'));
 await assert.rejects(exportReport(auth,member.token,'portfolio'),code('reauth_required'));
});
test.after(()=>w.close());
