import {AppError} from '../errors.mjs';
import {shape,v} from '../validate.mjs';
import {one,need,audit,change} from './common.mjs';
const place={location:v.opt(v.text(0,300)),onlineUrl:v.opt(v.url)},when={startsAt:v.time,endsAt:v.time};
const dates=i=>{if(new Date(i.endsAt)<=new Date(i.startsAt))throw new AppError('invalid_input',400,{fields:{endsAt:'يجب أن يكون بعد وقت البدء'}});};
export const meetings={
 'meetings.save':{role:'admin',input:shape({id:v.opt(v.id),title:v.text(3,200),kind:v.oneOf(['assembly','board','general']),audience:v.oneOf(['all','board']),description:v.opt(v.text(0,5000),''),...when,...place,agenda:v.opt(v.text(0,8000),'')}),async run(c,{member,input:i}){
  dates(i);if((i.kind==='board'&&i.audience!=='board')||(i.kind==='assembly'&&i.audience!=='all'))throw new AppError('audience_mismatch',400);
  const agenda=i.agenda.split('\n').map(x=>x.trim()).filter(Boolean);if(agenda.length>50||agenda.some(x=>x.length>300))throw new AppError('invalid_input',400,{fields:{agenda:'50 بنداً كحد أقصى، 300 حرف لكل بند'}});
  let id=i.id;
  if(id){const m=await need(c,'SELECT status,kind,audience FROM meetings WHERE id=$1',[id]);if(m.status!=='draft')throw new AppError('meeting_not_draft');if(m.kind!==i.kind||m.audience!==i.audience)throw new AppError('conflict');
   await change(c,'UPDATE meetings SET title=$2,description=$3,starts_at=$4,ends_at=$5,location=$6,online_url=$7 WHERE id=$1 RETURNING id',[id,i.title,i.description,i.startsAt,i.endsAt,i.location,i.onlineUrl]);
   await c.query('DELETE FROM agenda_items WHERE meeting_id=$1',[id]);
  }else id=(await one(c,'INSERT INTO meetings(title,kind,audience,description,starts_at,ends_at,location,online_url,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[i.title,i.kind,i.audience,i.description,i.startsAt,i.endsAt,i.location,i.onlineUrl,member.id])).id;
  for(const [n,title] of agenda.entries())await c.query('INSERT INTO agenda_items(meeting_id,position,title) VALUES($1,$2,$3)',[id,n+1,title]);
  await audit(c,member,i.id?'meeting.draft_updated':'meeting.draft_created','meeting',id);return {id};
 }},
 'meetings.schedule':{role:'admin',input:shape({id:v.id}),async run(c,{input:i}){return {invited:(await one(c,'SELECT schedule_meeting($1) AS n',[i.id])).n};}},
 'meetings.reschedule':{role:'admin',input:shape({id:v.id,...when,...place,reason:v.text(5,500)}),async run(c,{input:i}){dates(i);await c.query('SELECT reschedule_meeting($1,$2,$3,$4,$5,$6)',[i.id,i.startsAt,i.endsAt,i.location,i.onlineUrl,i.reason]);}},
 'meetings.cancel':{role:'admin',input:shape({id:v.id,reason:v.text(5,500)}),async run(c,{input:i}){await c.query('SELECT cancel_meeting($1,$2)',[i.id,i.reason]);}},
 'meetings.attach':{role:'admin',input:shape({id:v.id,documentVersionId:v.id}),async run(c,{member,input:i}){await c.query('INSERT INTO meeting_documents(meeting_id,document_version_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[i.id,i.documentVersionId]);await audit(c,member,'meeting.document_attached','meeting',i.id,{version:i.documentVersionId});}},
 'meetings.respond':{role:'member',input:shape({id:v.id,response:v.oneOf(['accepted','declined'])}),async run(c,{member,input:i}){
  // The meeting must be visible (RLS: invited and still in audience); the trigger rejects late or closed answers.
  await need(c,"SELECT id FROM meetings WHERE id=$1 AND status='scheduled'",[i.id]);
  await change(c,'UPDATE meeting_invites SET response=$3,response_at=now() WHERE meeting_id=$1 AND member_id=$2 RETURNING meeting_id',[i.id,member.id,i.response]);await audit(c,member,'meeting.responded','meeting',i.id,{response:i.response});
 }},
 'meetings.attendance':{role:'admin',input:shape({id:v.id,records:v.list(shape({memberId:v.id,present:v.bool}),1,500)}),async run(c,{member,input:i}){
  for(const r of i.records)await c.query('INSERT INTO attendance(meeting_id,member_id,present,marked_by) VALUES($1,$2,$3,$4) ON CONFLICT(meeting_id,member_id) DO UPDATE SET present=excluded.present,marked_by=excluded.marked_by,marked_at=now()',[i.id,r.memberId,r.present,member.id]);
  await audit(c,member,'meeting.attendance','meeting',i.id,{present:i.records.filter(x=>x.present).length,absent:i.records.filter(x=>!x.present).length});
 }},
 'meetings.finalize':{role:'admin',fresh:true,input:shape({id:v.id}),async run(c,{input:i}){await c.query('SELECT finalize_meeting($1)',[i.id]);}}
};
