import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import path from 'node:path';import net from 'node:net';
import {randomBytes} from 'node:crypto';
import {world,at,code} from './helpers/db.mjs';
import {castVote,pollDetail,listPolls} from '../src/server/voting.mjs';
import {officialResult} from '../src/domain/policy.mjs';
import {createStorage} from '../src/server/storage.mjs';import {createScanner} from '../src/server/scanner.mjs';
import {uploadDocument,downloadDocument,rescan} from '../src/server/files.mjs';import {exportReport} from '../src/server/exports.mjs';import {runCycle} from '../src/server/worker.mjs';
const w=await world(),{act,admin,board,board2,member,other,auth,pg}=w,reason='سبب تجريبي واضح';
const raw=(who,sql,params)=>auth.withMember(who.token,c=>c.query(sql,params));
// Moves a published poll's window into the past as the schema owner (guard disabled only for this fixture).
const expire=async id=>{await pg.query('ALTER TABLE portal.polls DISABLE TRIGGER poll_guard');await pg.query("UPDATE portal.polls SET opens_at=now()-interval '2 hours',closes_at=now()-interval '1 second' WHERE id=$1",[id]);await pg.query('ALTER TABLE portal.polls ENABLE TRIGGER poll_guard');};
const base={title:'تصويت تجريبي',description:'',kind:'decision',audience:'all',opensAt:at(-5),closesAt:at(60),allowAbstain:true,documentIds:[]};
const rule=(await act(admin,'rules.create',{label:'قاعدة اختبار',numerator:3,denominator:5,abstentionCounts:'yes',reference:'اختبار آلي فقط',approvedOn:'2026-01-01'})).id;
const make=async(patch={})=>{const {id}=await act(admin,'polls.save',{...base,ruleId:rule,...patch});return id;};
const opt=async(id,kind)=>(await pg.query('SELECT id FROM portal.poll_options WHERE poll_id=$1 AND kind=$2',[id,kind])).rows[0].id;
test('drafts are private; publication validates, snapshots and notifies',async()=>{
 await assert.rejects(make({ruleId:null}),code('invalid_input'));await assert.rejects(make({kind:'survey',options:'واحد'}),code('invalid_input'));await assert.rejects(make({closesAt:at(-10)}),code('invalid_input'));
 const id=await make({audience:'board'});assert.equal(await pollDetail(auth,board.token,id),null);
 await assert.rejects(raw(board,'SELECT publish_poll($1)',[id]),/forbidden/);await assert.rejects(raw(admin,"UPDATE polls SET status='published' WHERE id=$1",[id]));await assert.rejects(raw(admin,'INSERT INTO eligible_voters(poll_id,member_id) VALUES($1,$2)',[id,member.id]));
 assert.equal((await act(admin,'polls.publish',{id})).eligible,3);await assert.rejects(act(admin,'polls.publish',{id}),code('poll_not_draft'));await assert.rejects(act(admin,'polls.save',{...base,ruleId:rule,id}),code('poll_not_draft'));
 assert.equal(await pollDetail(auth,member.token,id),null);assert(!(await listPolls(auth,member.token)).some(p=>p.id===id));assert.equal(await castVote(auth,member.token,id,await opt(id,'yes')),false);
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM portal.notifications WHERE source_id=$1",[id])).rows[0].n,3);assert.equal((await raw(member,'SELECT 1 FROM polls WHERE id=$1',[id])).rows.length,0);
});
test('electorate stays frozen; administrator has one vote and cannot vote for others',async()=>{
 const id=await make();await act(admin,'polls.publish',{id});const late=await w.login(await w.add('انضم لاحقاً'));assert.equal(await castVote(auth,late.token,id,await opt(id,'yes')),false);
 assert(await castVote(auth,admin.token,id,await opt(id,'yes')));assert.equal(await castVote(auth,admin.token,id,await opt(id,'no')),false);
 await assert.rejects(raw(admin,'INSERT INTO votes(poll_id,member_id,option_id) VALUES($1,$2,$3)',[id,member.id,await opt(id,'yes')]));await assert.rejects(raw(admin,'UPDATE votes SET option_id=$1',[await opt(id,'no')]));await assert.rejects(raw(admin,'DELETE FROM votes'));
 await assert.rejects(act(member,'actions.set_status',{id,status:'done'}),code('not_found'));
 assert.equal((await raw(admin,'SELECT count(*)::int AS n FROM poll_turnout($1) WHERE voted',[id])).rows[0].n,1);assert.equal((await raw(member,'SELECT * FROM poll_turnout($1)',[id])).rows.length,0);
 await assert.rejects(exportReport(auth,admin.token,'ballots',id),code('not_found'),'named choices are not exported while open');
});
test('close only by server time; SQL tally equals the reference policy; result, certification and resolution rules',async()=>{
 const id=await make();await act(admin,'polls.publish',{id});for(const [p,k] of [[admin,'yes'],[board,'yes'],[member,'no'],[other,'abstain']])assert(await castVote(auth,p.token,id,await opt(id,k)));
 assert.equal((await raw(admin,'SELECT close_due_polls() AS n')).rows[0].n,0);await assert.rejects(act(admin,'resolutions.create',{pollId:id,title:'قرار',body:'نص القرار',reference:'Q1'}));
 await expire(id);assert.equal(await castVote(auth,board2.token,id,await opt(id,'yes')).catch(()=>false),false);
 const d=await pollDetail(auth,admin.token,id),s=d.result.snapshot;assert.equal(d.status,'closed');const ref=officialResult({eligible:s.eligible,yes:2,no:1,abstain:1,quorumNumerator:3,quorumDenominator:5,abstentionCountsForQuorum:true});for(const k of ['yes','no','abstain','required','participation','outcome'])assert.equal(s[k],ref[k],k);
 assert.equal((await pollDetail(auth,member.token,id)).result,null,'undisclosed until policy approval');await assert.rejects(pg.query("UPDATE portal.results SET snapshot='{}' WHERE poll_id=$1",[id]),/immutable/);await assert.rejects(raw(admin,"INSERT INTO results(poll_id,snapshot,calculation_version) VALUES($1,'{}','x')",[id]));
 await assert.rejects(act(admin,'resolutions.create',{pollId:id,title:'قرار',body:'نص القرار',reference:'Q1'}),code('result_not_certified_approved'));await act(admin,'polls.certify',{id,statement:'مصادقة تجريبية'});await assert.rejects(act(admin,'polls.certify',{id,statement:'مصادقة تجريبية'}),code('already_certified'));
 const r=(await act(admin,'resolutions.create',{pollId:id,title:'قرار',body:'نص القرار',reference:'Q1'})).id;assert.equal((await raw(member,'SELECT 1 FROM resolutions')).rows.length,0);await act(admin,'resolutions.publish',{id:r});assert.equal((await raw(member,'SELECT 1 FROM resolutions')).rows.length,1);
 await assert.rejects(pg.query("UPDATE portal.resolutions SET body='x' WHERE id=$1",[r]),/resolution_immutable/);await assert.rejects(act(admin,'polls.cancel',{id,reason}),code('poll_not_cancellable'));
 await act(admin,'settings.set',{key:'policy.result_disclosure',enabled:true,reference:'اختبار فقط'});const seen=await pollDetail(auth,member.token,id);assert.equal(seen.result.snapshot.outcome,'approved');assert(!JSON.stringify(seen.result).includes(admin.id));assert.equal((await raw(member,'SELECT member_id FROM votes WHERE poll_id=$1',[id])).rows.length,1);
 await act(admin,'settings.set',{key:'policy.result_disclosure',enabled:false,reference:'اختبار فقط'});assert((await exportReport(auth,admin.token,'ballots',id)).csv.includes('ممتنع'));
 const a=(await act(admin,'actions.create',{title:'متابعة',resolutionId:r,assigneeId:member.id,dueOn:'2027-01-01'})).id;assert.equal((await raw(other,'SELECT 1 FROM action_items')).rows.length,0);await act(member,'actions.set_status',{id:a,status:'done'});await assert.rejects(act(member,'actions.set_status',{id:a,status:'open'}),code('not_found'));
});
test('SQL tally matches the reference policy for ties, quorum failure and excluded abstentions',async()=>{
 const strict=(await act(admin,'rules.create',{label:'بلا ممتنعين',numerator:1,denominator:2,abstentionCounts:'no',reference:'اختبار',approvedOn:'2026-01-01'})).id;
 for(const [ruleId,votes] of [[rule,['yes','no','yes','no']],[rule,['yes']],[strict,['yes','abstain','abstain','abstain']],[strict,['yes','yes','no']],[strict,[]]]){
  const id=await make({ruleId});const {eligible}=await act(admin,'polls.publish',{id});for(const [i,k] of votes.entries())await castVote(auth,[admin,board,member,other][i].token,id,await opt(id,k));await expire(id);
  const s=(await pollDetail(auth,admin.token,id)).result.snapshot,n=k=>votes.filter(x=>x===k).length,q=ruleId===rule?[3,5,true]:[1,2,false];
  assert.equal(s.outcome,officialResult({eligible,yes:n('yes'),no:n('no'),abstain:n('abstain'),quorumNumerator:q[0],quorumDenominator:q[1],abstentionCountsForQuorum:q[2]}).outcome,votes.join());
 }
});
test('cancellation needs a reason, is visible to the electorate and blocks voting',async()=>{
 const id=await make();await act(admin,'polls.publish',{id});await assert.rejects(act(admin,'polls.cancel',{id,reason:''}),code('invalid_input'));await act(admin,'polls.cancel',{id,reason});assert.equal((await pollDetail(auth,member.token,id)).cancellation_reason,reason);assert.equal(await castVote(auth,member.token,id,await opt(id,'yes')),false);
 const draft=await make();await act(admin,'polls.cancel',{id:draft,reason});assert.equal(await pollDetail(auth,member.token,draft),null);
});
const dir=await mkdtemp(path.join(tmpdir(),'abyar-files-')),key=randomBytes(32),storage=createStorage({dir,key});
// Protocol-level stand-in for clamd: exercises the real client including chunking.
const clam=net.createServer(s=>{let b=Buffer.alloc(0);s.on('error',()=>{});s.on('data',d=>{b=Buffer.concat([b,d]);if(b.length>13&&b.subarray(-4).equals(Buffer.alloc(4)))s.end(b.includes('EICAR')?'stream: Eicar-Test-Signature FOUND\0':'stream: OK\0');});});await new Promise(r=>clam.listen(0,'127.0.0.1',r));
const files={storage,scanner:createScanner({clamHost:'127.0.0.1',clamPort:clam.address().port})},pdf=t=>Buffer.from('%PDF-1.7\n'+t),upload=(who,f,data=pdf('x'),d=files)=>uploadDocument(auth,who.token,data,'ملف ../../etc.pdf',f,d);
const doc={purpose:'document',title:'مستند',category:'report',scope:'all'};
test('documents: content sniffing, malware, quarantine, encryption, scope, versions, private owner',async()=>{
 await assert.rejects(upload(member,doc),code('forbidden'));await assert.rejects(upload(admin,doc,Buffer.from('<html>')),code('file_type'));await assert.rejects(upload(admin,doc,pdf('EICAR')),code('infected'));await assert.rejects(upload(admin,{...doc,scope:'private'}),code('invalid_input'));
 const q=await upload(admin,doc,pdf('q'),{storage,scanner:createScanner({clamHost:null})});assert.equal(q.scan,'pending');await assert.rejects(act(admin,'documents.publish_version',{id:q.versionId}),code('document_not_ready'));await assert.rejects(downloadDocument(auth,admin.token,q.versionId,files),code('not_found'));assert.equal((await rescan(auth,admin.token,q.versionId,files)).scan,'clean');
 const d=await upload(admin,{...doc,scope:'board'},pdf('سري'));await assert.rejects(downloadDocument(auth,board.token,d.versionId,files),code('not_found'));await act(admin,'documents.publish_version',{id:d.versionId});const got=await downloadDocument(auth,board.token,d.versionId,files);assert(got.data.equals(pdf('سري')));assert(!/[\/.]{2}/.test(got.filename));await assert.rejects(downloadDocument(auth,member.token,d.versionId,files),code('not_found'));
 for(const f of (await readdir(dir,{recursive:true,withFileTypes:true})).filter(x=>x.isFile()))assert(!(await readFile(path.join(f.parentPath,f.name))).includes('%PDF'));
 const v2=await upload(admin,{purpose:'version',documentId:d.id},pdf('v2'));assert.equal(v2.version,2);await assert.rejects(downloadDocument(auth,board.token,v2.versionId,files),code('not_found'));await assert.rejects(pg.query("UPDATE portal.document_versions SET sha256='x' WHERE id=$1",[d.versionId]),/immutable/);
 const p=await upload(admin,{...doc,category:'certificate',scope:'private',ownerId:member.id});await act(admin,'documents.publish_version',{id:p.versionId});await downloadDocument(auth,member.token,p.versionId,files);for(const x of [other,board])await assert.rejects(downloadDocument(auth,x.token,p.versionId,files),code('not_found'));
 // Attaching a board document to an all-member vote would leak it.
 const leak=await make({documentIds:[d.versionId]});await assert.rejects(act(admin,'polls.publish',{id:leak}),code('document_not_ready'));const ok=await make({audience:'board',documentIds:[d.versionId]});await act(admin,'polls.publish',{id:ok});await assert.rejects(act(admin,'documents.archive',{id:d.id}),code('document_in_use'));
});
const mtg={title:'اجتماع تجريبي',kind:'board',audience:'board',startsAt:at(60),endsAt:at(120),location:'القاعة',agenda:'بند أول\nبند ثان'};
const start=async id=>{await pg.query("UPDATE portal.meetings SET starts_at=now()-interval '1 hour' WHERE id=$1",[id]);};
test('meetings: scoped invitations, own RSVP only, change history, attendance is separate, minutes approved by exact version',async()=>{
 await assert.rejects(act(admin,'meetings.save',{...mtg,audience:'all'}),code('audience_mismatch'));const {id}=await act(admin,'meetings.save',mtg);assert.equal((await act(admin,'meetings.schedule',{id})).invited,3);
 assert.equal((await raw(member,'SELECT 1 FROM meetings WHERE id=$1',[id])).rows.length,0);assert.equal((await raw(member,'SELECT 1 FROM agenda_items WHERE meeting_id=$1',[id])).rows.length,0);await assert.rejects(act(member,'meetings.respond',{id,response:'accepted'}),code('not_found'));
 await act(board,'meetings.respond',{id,response:'accepted'});assert.equal((await raw(admin,"UPDATE meeting_invites SET response='declined' WHERE meeting_id=$1 AND member_id=$2 RETURNING member_id",[id,board.id])).rows.length,0);
 await act(admin,'meetings.reschedule',{id,startsAt:at(90),endsAt:at(150),location:'قاعة أخرى',reason});assert.equal((await pg.query('SELECT response FROM portal.meeting_invites WHERE meeting_id=$1 AND member_id=$2',[id,board.id])).rows[0].response,'pending');assert.equal((await raw(board,'SELECT previous FROM meeting_changes WHERE meeting_id=$1',[id])).rows[0].previous.location,'القاعة');
 await act(board,'meetings.respond',{id,response:'accepted'});await assert.rejects(act(admin,'meetings.attendance',{id,records:[{memberId:board.id,present:true}]}),code('meeting_not_started'));await start(id);await assert.rejects(act(board2,'meetings.respond',{id,response:'accepted'}),code('meeting_started'));
 await act(admin,'meetings.attendance',{id,records:[{memberId:board.id,present:false},{memberId:admin.id,present:true}]});await assert.rejects(act(admin,'meetings.finalize',{id}),code('attendance_incomplete'));await assert.rejects(act(admin,'meetings.attendance',{id,records:[{memberId:member.id,present:true}]}));
 await assert.rejects(upload(admin,{purpose:'minutes',meetingId:id}),code('not_found'));await act(admin,'meetings.attendance',{id,records:[{memberId:board2.id,present:true}]});await act(admin,'meetings.finalize',{id});await assert.rejects(act(admin,'meetings.attendance',{id,records:[{memberId:board.id,present:true}]}),code('meeting_final'));
 assert.deepEqual((await pg.query('SELECT i.response,a.present FROM portal.meeting_invites i JOIN portal.attendance a USING(meeting_id,member_id) WHERE i.meeting_id=$1 AND i.member_id=$2',[id,board.id])).rows[0],{response:'accepted',present:false});
 const v1=await upload(admin,{purpose:'minutes',meetingId:id},pdf('محضر ١')),mv=async v=>(await pg.query('SELECT id FROM portal.minute_versions WHERE document_version_id=$1',[v.versionId])).rows[0].id,state=async(p,v)=>(await raw(p,'SELECT minute_version_state($1) AS s',[v])).rows[0].s;
 const one=await mv(v1);await assert.rejects(make({kind:'minutes_approval',minuteVersionId:one,audience:'all'}).then(x=>act(admin,'polls.publish',{id:x})),code('audience_mismatch'));
 const p=await make({kind:'minutes_approval',minuteVersionId:one,audience:'board'});await act(admin,'polls.publish',{id:p});await downloadDocument(auth,board.token,v1.versionId,files);assert.equal((await pollDetail(auth,board.token,p)).documents[0].id,v1.versionId);
 const dup=await make({kind:'minutes_approval',minuteVersionId:one,audience:'board'});await assert.rejects(act(admin,'polls.publish',{id:dup}),code('minutes_already_submitted'));
 for(const x of [admin,board])await castVote(auth,x.token,p,await opt(p,'yes'));await expire(p);await pollDetail(auth,admin.token,p);assert.equal(await state(board,one),'voting');assert.equal(await state(admin,one),'awaiting_certification');await act(admin,'polls.certify',{id:p,statement:'مصادقة'});assert.equal(await state(board,one),'approved');
 const v2=await upload(admin,{purpose:'minutes',meetingId:id,changeNote:'تصحيح'},pdf('محضر ٢'));assert.equal(await state(admin,await mv(v2)),'draft');assert.equal(await state(admin,one),'approved');await assert.rejects(pg.query('UPDATE portal.minute_versions SET document_version_id=$1 WHERE id=$2',[v2.versionId,one]),/immutable/);
});
test('cancelled meeting stays visible with its reason and accepts nothing else',async()=>{
 const {id}=await act(admin,'meetings.save',{...mtg,kind:'assembly',audience:'all'});await act(admin,'meetings.schedule',{id});await act(admin,'meetings.cancel',{id,reason});assert.equal((await raw(member,'SELECT cancellation_reason AS r FROM meetings WHERE id=$1',[id])).rows[0].r,reason);await assert.rejects(act(member,'meetings.respond',{id,response:'accepted'}),code('not_found'));
});
test('news and support: audience, immutability after publication, private threads',async()=>{
 const {id}=await act(admin,'news.save',{title:'خبر المجلس',body:'نص الخبر',audience:'board'});assert.equal((await raw(board,'SELECT 1 FROM news')).rows.length,0);await act(admin,'news.publish',{id});assert.equal((await raw(board,'SELECT 1 FROM news')).rows.length,1);assert.equal((await raw(member,'SELECT 1 FROM news')).rows.length,0);await assert.rejects(act(admin,'news.save',{id,title:'تعديل',body:'نص آخر',audience:'all'}),code('not_found'));
 const s=(await act(member,'support.create',{kind:'general',subject:'استفسار',body:'نص الاستفسار'})).id;await assert.rejects(act(other,'support.reply',{id:s,body:'تطفل'}),code('not_found'));await assert.rejects(act(board,'support.reply',{id:s,body:'تطفل'}),code('not_found'));await act(admin,'support.reply',{id:s,body:'رد الإدارة'});assert.equal((await raw(member,'SELECT 1 FROM support_messages')).rows.length,2);await act(admin,'support.set_status',{id:s,status:'resolved'});await assert.rejects(act(member,'support.reply',{id:s,body:'متأخر'}),code('conflict'));
});
test('worker: closes due polls, reminds once, cleans up, reads no table; outbox retries without losing or duplicating',async()=>{
 await assert.rejects(w.worker.query('SELECT * FROM portal.members'));await assert.rejects(w.worker.query('SELECT portal.publish_poll($1)',[admin.id]));await assert.rejects(raw(admin,'SELECT run_maintenance()'));
 const p=await make();await act(admin,'polls.publish',{id:p});await expire(p);const {id}=await act(admin,'meetings.save',{...mtg,startsAt:at(600),endsAt:at(660)});await act(admin,'meetings.schedule',{id});
 await pg.query("INSERT INTO portal.login_flows(token_hash,stage,expires_at) VALUES('old','email',now()-interval '3 days')");const cycle=t=>runCycle({query:(q,x)=>w.worker.query(q,x),transport:t,origin:'https://example.invalid'});
 const r=await cycle();assert(r.polls_closed>=1&&r.reminders>=1&&r.flows>=1);assert.equal((await cycle()).reminders,0);
 let calls=[];const flaky={send:async m=>{calls.push(m);if(calls.length===1)throw Error('down');return true;}};
 await act(member,'notifications.preferences',{emailEnabled:true});await act(admin,'support.reply',{id:(await act(member,'support.create',{kind:'data',subject:'سؤال سري',body:'محتوى سري'})).id,body:'رد'});assert.equal((await cycle(flaky)).sent,0,'disabled until approved');
 await act(admin,'settings.set',{key:'notifications.email',enabled:true,reference:'اختبار فقط'});await act(admin,'support.reply',{id:(await pg.query("SELECT id FROM portal.support_requests WHERE subject='سؤال سري'")).rows[0].id,body:'رد ثان'});
 assert.equal((await cycle(flaky)).failed,1);assert.equal((await cycle(flaky)).sent,0,'backoff');await pg.query('UPDATE portal.delivery_jobs SET next_attempt_at=now()');assert.equal((await cycle(flaky)).sent,1);assert.equal((await cycle(flaky)).sent,0);assert(!JSON.stringify(calls).includes('سري'));assert.equal(calls[1].to,member.email);
});
const only={skip:w.real?false:'needs real PostgreSQL (npm run test:pg)'};
test('race: 20 parallel votes by one member record exactly one',only,async()=>{const id=await make();await act(admin,'polls.publish',{id});const y=await opt(id,'yes'),n=await opt(id,'no'),r=await Promise.all(Array.from({length:20},(_,i)=>castVote(auth,member.token,id,i%2?y:n).catch(()=>false)));assert.equal(r.filter(Boolean).length,1);assert.equal((await pg.query('SELECT 1 FROM portal.votes WHERE poll_id=$1',[id])).rows.length,1);});
test('race: votes against closing; tally always equals stored ballots and there is one result',only,async()=>{
 for(let i=0;i<8;i++){const id=await make();await act(admin,'polls.publish',{id});const y=await opt(id,'yes');await pg.query('ALTER TABLE portal.polls DISABLE TRIGGER poll_guard');await pg.query("UPDATE portal.polls SET closes_at=clock_timestamp()+interval '25 milliseconds' WHERE id=$1",[id]);await pg.query('ALTER TABLE portal.polls ENABLE TRIGGER poll_guard');
  const close=async()=>{for(let k=0;k<25;k++){await raw(admin,'SELECT close_due_polls()');await new Promise(r=>setTimeout(r,4));}};await Promise.all([...[board,member,other,board2].map(async(p,k)=>{await new Promise(r=>setTimeout(r,k*8));return castVote(auth,p.token,id,y).catch(()=>0);}),close(),w.worker.query('SELECT portal.run_maintenance()')]);await raw(admin,'SELECT close_due_polls()');
  const r=(await pg.query('SELECT snapshot FROM portal.results WHERE poll_id=$1',[id])).rows;assert.equal(r.length,1);assert.equal(r[0].snapshot.voted,(await pg.query('SELECT 1 FROM portal.votes WHERE poll_id=$1',[id])).rows.length);}
});
test('race: parallel withdrawals cannot overdraw; parallel publication happens once',only,async()=>{
 const e={memberId:other.id,kind:'contribution',quantity:'10',amount:'100',effectiveOn:'2026-01-01',reason,reference:'R'};await act(admin,'shares.record',e);
 // Same administrator from separate sessions, so requests are truly parallel up to the member lock.
 const r=await Promise.all(Array.from({length:6},()=>act(admin,'shares.record',{...e,kind:'adjustment',quantity:'-4',amount:'-40'}).then(()=>1,()=>0)));assert.equal(r.reduce((a,b)=>a+b),2);
 const id=await make(),p=await Promise.all([1,2,3].map(()=>act(admin,'polls.publish',{id}).then(()=>1,()=>0)));assert.equal(p.reduce((a,b)=>a+b),1);
});
test.after(async()=>{clam.close();await rm(dir,{recursive:true,force:true});await w.close();});
