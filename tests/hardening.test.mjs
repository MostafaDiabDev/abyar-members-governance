import test from 'node:test';
import assert from 'node:assert/strict';
import {world,at,code} from './helpers/db.mjs';
import {runAction} from '../src/server/actions.mjs';
import {createStorage} from '../src/server/storage.mjs';
import {uploadDocument,downloadDocument} from '../src/server/files.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
const w=await world(),{act,auth,member,other,board,board2,admin,pg}=w;
const raw=(who,q,p)=>auth.withMember(who.token,c=>c.query(q,p)),reason='سبب اختباري واضح';
const meeting=()=>act(admin,'meetings.save',{title:'اجتماع مجلس تجريبي',kind:'board',audience:'board',startsAt:at(10),endsAt:at(20),location:'اختبار',agenda:'بند'});
test('FR-G: board-source assignment denied by service and database; old tasks and notices are hidden',async()=>{
 const {id}=await meeting();
 const data={title:'مهمة مجلس',meetingId:id,assigneeId:member.id,dueOn:'2027-01-04'};
 await assert.rejects(act(admin,'actions.create',data),code('audience_mismatch'));
 await assert.rejects(raw(admin,"INSERT INTO action_items(title,meeting_id,assignee_id,due_on,created_by) VALUES('legacy',$1,$2,'2027-01-04',$3)",[id,member.id,admin.id]));
 // Historical pre-migration rows are retained but not disclosed.
 const old=(await pg.query("INSERT INTO portal.action_items(title,meeting_id,assignee_id,due_on,created_by) VALUES('legacy',$1,$2,'2027-01-04',$3) RETURNING id",[id,member.id,admin.id])).rows[0].id;
 await pg.query("INSERT INTO portal.notifications(member_id,title,source_type,source_id) VALUES($1,'legacy','action',$2)",[member.id,old]);
 assert.equal((await raw(member,'SELECT 1 FROM action_items WHERE id=$1',[old])).rows.length,0);
 assert.equal((await raw(member,'SELECT 1 FROM notifications WHERE source_id=$1',[old])).rows.length,0);
 const valid=(await act(admin,'actions.create',{...data,assigneeId:board2.id})).id;
 assert.equal((await raw(board2,'SELECT 1 FROM action_items WHERE id=$1',[valid])).rows.length,1);
 assert.equal((await raw(board2,'SELECT 1 FROM notifications WHERE source_id=$1',[valid])).rows.length,1);
 await act(admin,'members.set_board',{id:board2.id,isBoard:false,reason});await w.login(board2);
 assert.equal((await raw(board2,'SELECT 1 FROM action_items WHERE id=$1',[valid])).rows.length,0);
 assert.equal((await raw(board2,'SELECT 1 FROM notifications WHERE source_id=$1',[valid])).rows.length,0);
 await act(admin,'members.set_board',{id:board2.id,isBoard:true,reason});await w.login(board2);
});
test('FR-C: demoted board member cannot read, mark or claim queued board notices',async()=>{
 await act(board2,'notifications.preferences',{emailEnabled:true});
 await act(admin,'settings.set',{key:'notifications.email',enabled:true,reference:'اختبار فقط'});
 const n=(await act(admin,'news.save',{title:'خبر سري تجريبي',body:'محتوى',audience:'board'})).id;
 await act(admin,'news.publish',{id:n});
 const m=(await meeting()).id;await act(admin,'meetings.schedule',{id:m});
 const p=(await act(admin,'polls.save',{title:'استطلاع سري',kind:'survey',audience:'board',opensAt:at(-1),closesAt:at(10),options:'أ\nب',allowAbstain:false,documentIds:[]})).id;
 await act(admin,'polls.publish',{id:p});
 const ids=[n,m,p];
 assert.equal((await raw(board2,'SELECT 1 FROM notifications WHERE source_id=ANY($1::uuid[])',[ids])).rows.length,3);
 const jobs=(await pg.query('SELECT j.id FROM portal.delivery_jobs j JOIN portal.notifications n ON n.id=j.notification_id WHERE n.member_id=$1 AND n.source_id=ANY($2::uuid[])',[board2.id,ids])).rows.map(x=>x.id);
 assert.equal(jobs.length,3);
 await act(admin,'members.set_board',{id:board2.id,isBoard:false,reason});await w.login(board2);
 assert.equal((await raw(board2,'SELECT 1 FROM notifications WHERE source_id=ANY($1::uuid[])',[ids])).rows.length,0);
 assert.equal((await raw(board2,'UPDATE notifications SET read_at=now() WHERE source_id=ANY($1::uuid[]) RETURNING id',[ids])).rows.length,0);
 assert(!(await w.worker.query('SELECT * FROM portal.claim_deliveries(50)')).rows.some(x=>jobs.includes(x.id)));
 await act(admin,'members.set_board',{id:board2.id,isBoard:true,reason});await w.login(board2);
 await act(admin,'settings.set',{key:'notifications.email',enabled:false,reference:'اختبار فقط'});
});
test('FR-G: minutes cannot be published outside the approval poll; inaccessible state stays private',async()=>{
 const {id}=await meeting();await act(admin,'meetings.schedule',{id});
 await pg.query("UPDATE portal.meetings SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE id=$1",[id]);
 await act(admin,'meetings.attendance',{id,records:(await pg.query('SELECT member_id FROM portal.meeting_invites WHERE meeting_id=$1',[id])).rows.map(r=>({memberId:r.member_id,present:true}))});
 await act(admin,'meetings.finalize',{id});
 const dir=await mkdtemp(path.join(tmpdir(),'abyar-hardening-')),deps={storage:createStorage({dir,key:randomBytes(32)}),scanner:{scan:async()=>'clean'}};
 try{
  const up=await uploadDocument(auth,admin.token,Buffer.from('%PDF-1.4 synthetic'),'synthetic.pdf',{purpose:'minutes',meetingId:id},deps);
  const mv=(await pg.query('SELECT id FROM portal.minute_versions WHERE document_version_id=$1',[up.versionId])).rows[0].id;
  await assert.rejects(act(admin,'documents.publish_version',{id:up.versionId}),code('minutes_publish_via_poll'));
  await assert.rejects(raw(admin,'UPDATE document_versions SET published_at=now() WHERE id=$1',[up.versionId]),/minutes_publish_via_poll/);
  await assert.rejects(raw(admin,"UPDATE documents SET status='published' WHERE id=$1",[up.id]),/minutes_publish_via_poll/);
  await assert.rejects(downloadDocument(auth,board.token,up.versionId,deps),code('not_found'));
  assert.equal((await raw(member,'SELECT minute_version_state($1) AS s',[mv])).rows[0].s,null);
  const rule=(await act(admin,'rules.create',{label:'اختبار فقط',numerator:1,denominator:2,abstentionCounts:'no',reference:'اختبار',approvedOn:'2026-01-01'})).id;
  const p=(await act(admin,'polls.save',{title:'اختبار محضر',kind:'minutes_approval',audience:'board',ruleId:rule,minuteVersionId:mv,opensAt:at(-5),closesAt:at(10),documentIds:[]})).id;
  await act(admin,'polls.publish',{id:p});assert((await downloadDocument(auth,board.token,up.versionId,deps)).data.includes('synthetic'));
  await assert.rejects(downloadDocument(auth,member.token,up.versionId,deps),code('not_found'));
  assert.equal((await raw(member,'SELECT minute_version_state($1) AS s',[mv])).rows[0].s,null);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('FR-A: reserve contact requests before delivery; repeated rejected requests never send',async()=>{
 const input={channel:'phone',value:'0508765432',reason},before=w.provider.sent.length;
 const request=await act(member,'identity.request_contact',input);
 for(let i=0;i<3;i++)await assert.rejects(act(member,'identity.request_contact',input),code('request_already_open'));
 assert.equal(w.provider.sent.length-before,1);
 await act(member,'identity.cancel',{id:request.id});
});
test('FR-A: provider failure consumes member quota and leaves no open request',async()=>{
 let sends=0;
 const deps={...w.deps,smsDailyLimit:200,provider:{send:async()=>{sends++;throw Error('synthetic interruption');}}};
 for(let i=0;i<3;i++)await assert.rejects(runAction(auth,other.token,'identity.request_contact',{channel:'phone',value:'05087654'+(40+i),reason},deps),code('delivery_failed'));
 await assert.rejects(runAction(auth,other.token,'identity.request_contact',{channel:'phone',value:'0508765449',reason},deps),code('delivery_limited'));
 assert.equal(sends,3);assert.equal((await raw(other,"SELECT count(*)::int AS n FROM identity_requests WHERE status='verifying'")).rows[0].n,0);
});
test.after(()=>w.close());
