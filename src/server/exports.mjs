import {AppError} from './errors.mjs';
import {authorized} from './actions.mjs';
import {rows,need,audit} from './modules/common.mjs';
import {shape,v} from './validate.mjs';
import {currentDisclosures,disclosureLabels} from './modules/disclosures.mjs';
import {exportMeetingCalendar} from './calendar.mjs';
import {entryKind} from '../domain/labels.mjs';
import {toCsv} from './sheets.mjs';
const day="YYYY-MM-DD HH24:MI",at=c=>`to_char(${c} AT TIME ZONE 'Asia/Riyadh','${day}')`;
// Closed list of reports; each is logged with its row count.
const reports={
 'institution-spaces':{head:['المعرف','النوع','العنوان','الوصف','النطاق','الحالة','الإنجاز','البداية','الموعد','الميزانية (ر.س)','التكلفة (ر.س)','الإيراد (ر.س)','المرجع','الإصدار'],sql:'SELECT id,kind,title,description,audience,status,progress,starts_on::text,due_on::text,budget_sar::text,cost_sar::text,revenue_sar::text,reference,revision FROM institutional_spaces ORDER BY updated_at DESC,id'},
 'institution-items':{entity:'SELECT id FROM institutional_spaces WHERE id=$1',head:['المعرف','النوع','العنوان','الوصف','النطاق','الحالة','الموعد','المسؤول','المخاطر','قيمة العقد','المستهدف','الفعلي','الوحدة','المرجع','الإصدار'],sql:'SELECT i.id,i.kind,i.title,i.description,i.audience,i.status,i.due_on::text,m.name,i.severity,i.contract_amount::text,i.metric_target::text,i.metric_actual::text,i.metric_unit,i.reference,i.revision FROM institutional_items i LEFT JOIN members m ON m.id=i.assignee_id WHERE i.space_id=$1 ORDER BY i.created_at,i.id'},
 'institution-history':{entity:'SELECT id FROM institutional_spaces WHERE id=$1',head:['السجل','معرف العنصر','المنفذ','الإجراء','قبل','بعد','الوقت'],sql:`SELECT h.entity_type,h.entity_id,m.name,h.action,h.before_record::text,h.after_record::text,${at('h.created_at')} FROM institutional_history h LEFT JOIN members m ON m.id=h.actor_id WHERE h.space_id=$1 ORDER BY h.id`},
 members:{head:['رقم العضوية','الاسم','الجوال','البريد','الحالة','مجلس الإدارة','مدير','تاريخ الانضمام'],sql:`SELECT member_no,name,phone,email,status,is_board,is_admin,${at('joined_at')} FROM members WHERE member_no IS NOT NULL ORDER BY member_no`},
 disclosures:{head:['معرف الإفصاح','رقم العضوية','العضو','النوع','تاريخ السريان','السنة المالية','القيمة','مسحوب','المرجع','يستبدل','وقت التسجيل'],sql:`SELECT p.id,m.member_no,m.name,p.kind,p.effective_on::text,p.period_year,p.amount::text,p.withdrawn,p.reference,p.supersedes_id,${at('p.created_at')} FROM portfolio_disclosures p JOIN members m ON m.id=p.member_id ORDER BY p.created_at,p.id`},
 shares:{head:['رقم العضوية','الاسم','النوع','عدد الأسهم','المبلغ (ر.س)','تاريخ الحركة','البيان','المرجع'],sql:`SELECT m.member_no,m.name,s.kind,s.quantity_delta::text,s.amount_sar::text,${at('s.effective_at')},s.reason,s.reference FROM share_entries s JOIN members m ON m.id=s.member_id ORDER BY s.created_at,s.id`},
 audit:{head:['الوقت','المنفذ','الإجراء','النوع','المعرف','التفاصيل'],sql:`SELECT ${at('a.created_at')},m.name,a.action,a.entity_type,a.entity_id,a.details::text FROM audit_events a LEFT JOIN members m ON m.id=a.actor_id ORDER BY a.id DESC LIMIT 10000`},
 attendance:{entity:"SELECT id FROM meetings WHERE id=$1 AND status='held'",head:['رقم العضوية','الاسم','الرد على الدعوة','الحضور الفعلي'],sql:"SELECT m.member_no,m.name,i.response,CASE WHEN a.present THEN 'حاضر' WHEN a.present=false THEN 'غائب' ELSE '' END FROM meeting_invites i JOIN members m ON m.id=i.member_id LEFT JOIN attendance a ON a.meeting_id=i.meeting_id AND a.member_id=i.member_id WHERE i.meeting_id=$1 ORDER BY m.member_no"},
 ballots:{entity:"SELECT id FROM polls WHERE id=$1 AND status='closed'",head:['رقم العضوية','الاسم','الاختيار','وقت التصويت'],sql:`SELECT m.member_no,m.name,o.label,${at('v.cast_at')} FROM eligible_voters e JOIN members m ON m.id=e.member_id LEFT JOIN votes v ON v.poll_id=e.poll_id AND v.member_id=e.member_id LEFT JOIN poll_options o ON o.poll_id=v.poll_id AND o.id=v.option_id WHERE e.poll_id=$1 ORDER BY m.member_no`}
};
export async function exportReport(auth,token,kind,id=null){
 if(kind==='calendar')return authorized(auth,token,{role:'member',fresh:true},(c,member)=>exportMeetingCalendar(c,member,id));
 if(kind==='portfolio')return authorized(auth,token,{role:'member',fresh:true},async(c,member)=>{
  if(id!==null)throw new AppError('invalid_input',400);
  const ledger=await rows(c,`SELECT kind,quantity_delta::text AS q,amount_sar::text AS a,${at('effective_at')} AS effective,reason,reference FROM share_entries WHERE member_id=$1 ORDER BY created_at,id`,[member.id]);
  const approved=await currentDisclosures(c,member.id);
  const data=[['النوع','تاريخ السريان (الرياض)','السنة المالية','حركة الأسهم','حركة المساهمات (ر.س)','قيمة الإفصاح','الوحدة','البيان','المرجع'],
   ...ledger.map(p=>[entryKind[p.kind],p.effective,'',p.q,p.a,'','',''+p.reason,p.reference]),
   ...approved.map(p=>[disclosureLabels[p.kind],p.effective_on,p.period_year,'','',p.amount,p.kind==='ownership'?'%':'SAR','',p.reference])];
  await audit(c,member,'export.created','portfolio',member.id,{rows:data.length-1});
  return {csv:toCsv(data),filename:'abyar-my-portfolio.csv'};
 });
 return authorized(auth,token,{role:'admin',fresh:true},async(c,member)=>{
  const r=Object.hasOwn(reports,kind)?reports[kind]:null;if(!r)throw new AppError('not_found',404);
  let entity=null;if(r.entity){entity=shape({id:v.id})({id}).id;await need(c,r.entity,[entity]);}
  const data=(await rows(c,r.sql,entity?[entity]:[])).map(x=>Object.values(x));
  await c.query('INSERT INTO exports(actor_id,kind,entity_id,row_count) VALUES($1,$2,$3,$4)',[member.id,kind,entity,data.length]);await audit(c,member,'export.created',kind,entity,{rows:data.length});
  return {csv:toCsv([r.head,...data]),filename:`abyar-${kind}-${new Date().toISOString().slice(0,10)}.csv`};
 });
}
