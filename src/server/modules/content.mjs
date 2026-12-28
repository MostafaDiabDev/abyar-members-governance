import {AppError} from '../errors.mjs';
import {shape,v} from '../validate.mjs';
import {one,need,audit,change,notify,audienceIds,adminIds} from './common.mjs';
export const content={
 'documents.publish_version':{role:'admin',input:shape({id:v.id}),async run(c,{member,input}){
  const d=await need(c,'SELECT v.id,v.document_id,v.scan_status,v.published_at,d.title,d.scope,d.owner_id,d.status,d.category FROM document_versions v JOIN documents d ON d.id=v.document_id WHERE v.id=$1 FOR UPDATE OF v',[input.id]);
  if(d.category==='minutes')throw new AppError('minutes_publish_via_poll');
  if(d.scan_status!=='clean'||d.status==='archived')throw new AppError('document_not_ready');if(d.published_at)throw new AppError('conflict');
  await c.query('UPDATE document_versions SET published_at=now() WHERE id=$1',[d.id]);if(d.status==='draft')await c.query("UPDATE documents SET status='published' WHERE id=$1",[d.document_id]);
  await audit(c,member,'document.published','document_version',d.id,{document:d.document_id,scope:d.scope});
  await notify(c,d.scope==='private'?[d.owner_id]:await audienceIds(c,d.scope),'مستند جديد: '+d.title,'document',d.document_id);
 }},
 'documents.archive':{role:'admin',input:shape({id:v.id}),async run(c,{member,input}){
  // Evidence of a published vote, meeting or minutes must stay readable.
  if(await one(c,"SELECT 1 FROM documents d WHERE d.id=$1 AND (d.category='minutes' OR EXISTS(SELECT 1 FROM document_versions v WHERE v.document_id=d.id AND (EXISTS(SELECT 1 FROM poll_documents x WHERE x.document_version_id=v.id) OR EXISTS(SELECT 1 FROM meeting_documents x WHERE x.document_version_id=v.id))))",[input.id]))throw new AppError('document_in_use');
  await change(c,"UPDATE documents SET status='archived' WHERE id=$1 AND status<>'archived' RETURNING id",[input.id]);await audit(c,member,'document.archived','document',input.id);}},
 'news.save':{role:'admin',input:shape({id:v.opt(v.id),title:v.text(3,200),body:v.text(3,10000),audience:v.oneOf(['all','board'])}),async run(c,{member,input:i}){
  let id=i.id;if(id)await change(c,'UPDATE news SET title=$2,body=$3,audience=$4 WHERE id=$1 AND published_at IS NULL RETURNING id',[id,i.title,i.body,i.audience]);
  else id=(await one(c,'INSERT INTO news(title,body,audience,created_by) VALUES($1,$2,$3,$4) RETURNING id',[i.title,i.body,i.audience,member.id])).id;
  await audit(c,member,'news.saved','news',id);return {id};
 }},
 'news.publish':{role:'admin',input:shape({id:v.id}),async run(c,{member,input}){
  const n=await change(c,'UPDATE news SET published_at=now() WHERE id=$1 AND published_at IS NULL RETURNING title,audience',[input.id]);await audit(c,member,'news.published','news',input.id);await notify(c,await audienceIds(c,n.audience),'خبر جديد: '+n.title,'news',input.id);
 }},
 'news.archive':{role:'admin',input:shape({id:v.id}),async run(c,{member,input}){await change(c,'UPDATE news SET archived_at=now() WHERE id=$1 AND archived_at IS NULL RETURNING id',[input.id]);await audit(c,member,'news.archived','news',input.id);}},
 'support.create':{role:'member',input:shape({kind:v.oneOf(['general','data','technical','complaint','suggestion']),subject:v.text(3,200),body:v.text(3,5000)}),async run(c,{member,input}){
  const n=await one(c,"SELECT count(*)::int AS n FROM support_requests WHERE member_id=$1 AND created_at>now()-interval '1 day'",[member.id]);if(n.n>=10)throw new AppError('conflict');
  const r=await one(c,'INSERT INTO support_requests(member_id,kind,subject) VALUES($1,$2,$3) RETURNING id',[member.id,input.kind,input.subject]);await c.query('INSERT INTO support_messages(request_id,author_id,body) VALUES($1,$2,$3)',[r.id,member.id,input.body]);
  await audit(c,member,'support.opened','support_request',r.id);await notify(c,await adminIds(c),'طلب دعم جديد: '+input.subject,'support',r.id);return {id:r.id};
 }},
 'support.reply':{role:'member',input:shape({id:v.id,body:v.text(1,5000)}),async run(c,{member,input}){
  const r=await need(c,'SELECT member_id,subject,status FROM support_requests WHERE id=$1',[input.id]);if(r.status==='resolved')throw new AppError('conflict');
  await c.query('INSERT INTO support_messages(request_id,author_id,body) VALUES($1,$2,$3)',[input.id,member.id,input.body]);
  await notify(c,member.id===r.member_id?await adminIds(c):[r.member_id],'رد جديد على طلب الدعم: '+r.subject,'support',input.id);
 }},
 'support.set_status':{role:'admin',input:shape({id:v.id,status:v.oneOf(['pending','in_progress','resolved'])}),async run(c,{member,input}){
  const r=await change(c,'UPDATE support_requests SET status=$2 WHERE id=$1 RETURNING member_id,subject',[input.id,input.status]);await audit(c,member,'support.status','support_request',input.id,{to:input.status});await notify(c,[r.member_id],'تحديث حالة طلب الدعم: '+r.subject,'support',input.id);
 }}
};
