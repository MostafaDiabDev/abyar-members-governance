import {load} from '../../../../src/server/portal.mjs';
import {rows,need,one} from '../../../../src/server/modules/common.mjs';
import {UUID} from '../../../../src/server/validate.mjs';
import {AppError} from '../../../../src/server/errors.mjs';
import {PageHead,Panel,Facts,Badge,Notice,dateTime} from '../../../../src/ui/kit.jsx';
import {ActionButton,ExportButton} from '../../../../src/ui/forms.jsx';
import * as L from '../../../../src/domain/labels.mjs';
export default async function Page({params}){
 const {id}=await params,{data:d}=await load('member',async(c,u)=>{if(!UUID.test(id))throw new AppError('not_found',404);return {
  m:await need(c,'SELECT m.*,m.starts_at>now() AS upcoming,i.response,i.response_at,a.present FROM meetings m JOIN meeting_invites i ON i.meeting_id=m.id AND i.member_id=$2 LEFT JOIN attendance a ON a.meeting_id=m.id AND a.member_id=$2 WHERE m.id=$1',[id,u.id]),
  calendarEnabled:(await one(c,"SELECT setting_enabled('policy.calendar_export') AS enabled")).enabled,
  agenda:await rows(c,'SELECT id,title FROM agenda_items WHERE meeting_id=$1 ORDER BY position',[id]),docs:await rows(c,'SELECT v.id,d.title,v.version FROM meeting_documents x JOIN document_versions v ON v.id=x.document_version_id JOIN documents d ON d.id=v.document_id WHERE x.meeting_id=$1',[id]),
  changes:await rows(c,'SELECT id,previous,reason,created_at FROM meeting_changes WHERE meeting_id=$1 ORDER BY id DESC',[id])};}),{m}=d;
 return <><PageHead title={m.title} back={['/meetings','الاجتماعات']}><Badge of={L.meetingStatus[m.status]}/>{d.calendarEnabled&&m.status==='scheduled'&&m.upcoming&&<ExportButton kind="calendar" id={id} label="تنزيل الموعد للتقويم"/>}</PageHead>{m.status==='cancelled'&&<Notice tone="bad">أُلغي الاجتماع. السبب: {m.cancellation_reason}</Notice>}
 {d.calendarEnabled&&m.status==='scheduled'&&m.upcoming&&<p className="note">ملف التقويم اختياري ويتضمن موعداً عاماً فقط. لن يتحدث تلقائياً عند تغيير الموعد أو إلغائه؛ راجع المنصة دائماً.</p>}
 <div className="columns"><div className="stack"><Panel><Facts items={[['النوع',L.meetingKind[m.kind]],['البداية',dateTime(m.starts_at)],['النهاية',dateTime(m.ends_at)],['المكان',m.location],['الرابط',m.online_url&&m.status==='scheduled'&&<a key="u" href={m.online_url} target="_blank" rel="noopener noreferrer">فتح رابط الاجتماع</a>]]}/>{m.description&&<p className="prose">{m.description}</p>}</Panel>
 <Panel title="جدول الأعمال">{d.agenda.length?<ol className="agenda">{d.agenda.map(a=><li key={a.id}>{a.title}</li>)}</ol>:<p className="note">لم يُضف جدول أعمال.</p>}</Panel>{d.changes.length>0&&<Panel title="التغييرات على الموعد"><ul className="list">{d.changes.map(x=><li key={x.id}><div><h3>{x.reason}</h3><span className="note">كان {dateTime(x.previous.starts_at)}{x.previous.location?' · '+x.previous.location:''} · عُدل {dateTime(x.created_at)}</span></div></li>)}</ul></Panel>}</div>
 <div className="stack"><Panel title="ردك على الدعوة" action={<Badge of={L.rsvp[m.response]}/>}>{m.status==='scheduled'&&m.upcoming?<div className="row">{m.response!=='accepted'&&<ActionButton action="meetings.respond" body={{id,response:'accepted'}} label="سأحضر" success="سُجل ردك" tone=""/>}{m.response!=='declined'&&<ActionButton action="meetings.respond" body={{id,response:'declined'}} label="أعتذر عن الحضور" success="سُجل ردك" tone="secondary"/>}</div>:<p className="note">الرد مغلق.</p>}{m.present!==null&&<p>الحضور المسجل: {m.present?'حاضر':'غائب'}</p>}</Panel>
 <Panel title="المرفقات">{d.docs.length?<ul className="list">{d.docs.map(x=><li key={x.id}><a href={'/api/files/'+x.id} download>{x.title}</a></li>)}</ul>:<p className="note">لا توجد مرفقات.</p>}</Panel></div></div></>;
}
