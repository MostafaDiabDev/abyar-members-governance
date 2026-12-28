import {AppError} from '../errors.mjs';
import {shape,v} from '../validate.mjs';
import {one,need,audit,change,notify,rows} from './common.mjs';
const formal={yes:'موافق',no:'غير موافق',abstain:'ممتنع'};
const input=shape({id:v.opt(v.id),title:v.text(3,200),description:v.opt(v.text(0,5000),''),kind:v.oneOf(['survey','decision','minutes_approval']),audience:v.oneOf(['all','board']),
 opensAt:v.time,closesAt:v.time,options:v.opt(v.text(0,4000),''),allowAbstain:v.bool,ruleId:v.opt(v.id),minuteVersionId:v.opt(v.id),documentIds:v.ids(20)});
export const polls={
 'rules.create':{role:'admin',fresh:true,input:shape({label:v.text(3,150),numerator:v.int(1,1000),denominator:v.int(1,1000),abstentionCounts:v.oneOf(['yes','no']),reference:v.text(3,300),approvedOn:v.day}),async run(c,{member,input:i}){
  if(i.numerator>i.denominator)throw new AppError('invalid_input',400,{fields:{denominator:'المقام أكبر من البسط أو يساويه'}});
  const r=await one(c,"INSERT INTO voting_rules(label,quorum_numerator,quorum_denominator,abstention_counts_for_quorum,approval_reference,approved_at,created_by) VALUES($1,$2,$3,$4,$5,($6||'T00:00:00+03:00')::timestamptz,$7) RETURNING id",[i.label,i.numerator,i.denominator,i.abstentionCounts==='yes',i.reference,i.approvedOn,member.id]);
  await audit(c,member,'rule.registered','voting_rule',r.id,{reference:i.reference,quorum:i.numerator+'/'+i.denominator});return {id:r.id};
 }},
 'polls.save':{role:'admin',input,async run(c,{member,input:i}){
  if(i.kind==='survey')i.ruleId=null;else if(!i.ruleId)throw new AppError('invalid_input',400,{fields:{ruleId:'اختر قاعدة معتمدة'}});
  if((i.kind==='minutes_approval')!==!!i.minuteVersionId)throw new AppError('invalid_input',400,{fields:{minuteVersionId:'حدد نسخة المحضر'}});
  if(new Date(i.closesAt)<=new Date(i.opensAt))throw new AppError('invalid_input',400,{fields:{closesAt:'يجب أن يكون بعد وقت البدء'}});
  const options=i.kind==='survey'?[...new Set(i.options.split('\n').map(x=>x.trim()).filter(Boolean))].map(label=>({label,kind:'custom'})):['yes','no',...(i.allowAbstain?['abstain']:[])].map(kind=>({kind,label:formal[kind]}));
  if(options.length<2||options.length>20||options.some(o=>o.label.length>200))throw new AppError('invalid_input',400,{fields:{options:'من خيارين إلى 20 خياراً، كل خيار في سطر'}});
  let id=i.id;
  if(id){
   const p=await need(c,"SELECT kind,status,minute_version_id FROM polls WHERE id=$1",[id]);if(p.status!=='draft')throw new AppError('poll_not_draft');if(p.kind!==i.kind||p.minute_version_id!==i.minuteVersionId)throw new AppError('conflict');
   await change(c,'UPDATE polls SET title=$2,description=$3,audience=$4,opens_at=$5,closes_at=$6,rule_id=$7 WHERE id=$1 RETURNING id',[id,i.title,i.description,i.audience,i.opensAt,i.closesAt,i.ruleId]);
   await c.query('DELETE FROM poll_options WHERE poll_id=$1',[id]);await c.query('DELETE FROM poll_documents WHERE poll_id=$1',[id]);
  }else id=(await one(c,'INSERT INTO polls(title,description,kind,audience,opens_at,closes_at,rule_id,minute_version_id,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[i.title,i.description,i.kind,i.audience,i.opensAt,i.closesAt,i.ruleId,i.minuteVersionId,member.id])).id;
  for(const o of options)await c.query('INSERT INTO poll_options(poll_id,label,kind) VALUES($1,$2,$3)',[id,o.label,o.kind]);
  for(const d of i.documentIds)await c.query('INSERT INTO poll_documents(poll_id,document_version_id) VALUES($1,$2)',[id,d]);
  await audit(c,member,i.id?'poll.draft_updated':'poll.draft_created','poll',id,{kind:i.kind,audience:i.audience});return {id};
 }},
 'polls.publish':{role:'admin',fresh:true,input:shape({id:v.id}),async run(c,{input:i}){return {eligible:(await one(c,'SELECT publish_poll($1) AS n',[i.id])).n};}},
 'polls.cancel':{role:'admin',fresh:true,input:shape({id:v.id,reason:v.text(5,1000)}),async run(c,{input:i}){await c.query('SELECT cancel_poll($1,$2)',[i.id,i.reason]);}},
 'polls.certify':{role:'admin',fresh:true,input:shape({id:v.id,statement:v.text(5,1000)}),async run(c,{member,input:i}){
  await need(c,'SELECT poll_id FROM results WHERE poll_id=$1',[i.id]);
  await c.query("INSERT INTO result_certifications(poll_id,certified_by,statement,snapshot_sha256) VALUES($1,$2,$3,'')",[i.id,member.id,i.statement]);await audit(c,member,'poll.certified','poll',i.id);
 }},
 'resolutions.create':{role:'admin',fresh:true,input:shape({pollId:v.id,title:v.text(3,200),body:v.text(3,5000),reference:v.text(1,60)}),async run(c,{member,input:i}){
  const r=await one(c,"INSERT INTO resolutions(poll_id,title,body,reference,status,created_by) VALUES($1,$2,$3,$4,'pending',$5) RETURNING id",[i.pollId,i.title,i.body,i.reference,member.id]);await audit(c,member,'resolution.created','resolution',r.id,{poll:i.pollId});return {id:r.id};
 }},
 'resolutions.publish':{role:'admin',fresh:true,input:shape({id:v.id}),async run(c,{member,input:i}){
  const r=await need(c,'SELECT r.title,r.poll_id,r.published_at FROM resolutions r WHERE r.id=$1 FOR UPDATE',[i.id]);if(r.published_at)throw new AppError('conflict');
  await c.query('UPDATE resolutions SET published_at=now() WHERE id=$1',[i.id]);await audit(c,member,'resolution.published','resolution',i.id);
  await notify(c,(await rows(c,'SELECT member_id FROM eligible_voters WHERE poll_id=$1',[r.poll_id])).map(x=>x.member_id),'صدر قرار: '+r.title,'resolution',i.id);
 }},
 'resolutions.set_status':{role:'admin',input:shape({id:v.id,status:v.oneOf(['pending','in_progress','completed','archived'])}),async run(c,{member,input:i}){
  const r=await need(c,'SELECT status FROM resolutions WHERE id=$1 FOR UPDATE',[i.id]);await c.query('UPDATE resolutions SET status=$2 WHERE id=$1',[i.id,i.status]);await audit(c,member,'resolution.status','resolution',i.id,{from:r.status,to:i.status});
 }},
 'actions.create':{role:'admin',input:shape({title:v.text(3,300),resolutionId:v.opt(v.id),meetingId:v.opt(v.id),assigneeId:v.id,dueOn:v.day}),async run(c,{member,input:i}){
  if(!i.resolutionId===!i.meetingId)throw new AppError('invalid_input',400);
  await need(c,"SELECT id FROM members WHERE id=$1 AND status='active'",[i.assigneeId]);
  if(!(await one(c,'SELECT action_audience_allowed($1,$2,$3) AS allowed',[i.resolutionId,i.meetingId,i.assigneeId])).allowed)throw new AppError('audience_mismatch',403);
  const r=await one(c,'INSERT INTO action_items(title,resolution_id,meeting_id,assignee_id,due_on,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[i.title,i.resolutionId,i.meetingId,i.assigneeId,i.dueOn,member.id]);
  await audit(c,member,'action.created','action_item',r.id,{assignee:i.assigneeId});await notify(c,[i.assigneeId],'أُسندت إليك مهمة متابعة: '+i.title,'action',r.id);return {id:r.id};
 }},
 'actions.set_status':{role:'member',input:shape({id:v.id,status:v.oneOf(['open','in_progress','done','cancelled'])}),async run(c,{member,input:i}){
  if(i.status==='cancelled'&&!member.isAdmin)throw new AppError('forbidden',403);
  await change(c,'UPDATE action_items SET status=$2,updated_at=now() WHERE id=$1 RETURNING id',[i.id,i.status]);await audit(c,member,'action.status','action_item',i.id,{to:i.status});
 }}
};
