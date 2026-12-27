import {AppError} from './errors.mjs';
import {authorized} from './actions.mjs';
import {rows,need,audit} from './modules/common.mjs';
import {shape,v} from './validate.mjs';
import {toCsv} from './sheets.mjs';
const day="YYYY-MM-DD HH24:MI",at=c=>`to_char(${c} AT TIME ZONE 'Asia/Riyadh','${day}')`;
// Closed list of reports; each is logged with its row count.
const reports={
 members:{head:['رقم العضوية','الاسم','الجوال','البريد','الحالة','مجلس الإدارة','مدير','تاريخ الانضمام'],sql:`SELECT member_no,name,phone,email,status,is_board,is_admin,${at('joined_at')} FROM members ORDER BY member_no`},
 shares:{head:['رقم العضوية','الاسم','النوع','عدد الأسهم','المبلغ (ر.س)','تاريخ الحركة','البيان','المرجع'],sql:`SELECT m.member_no,m.name,s.kind,s.quantity_delta::text,s.amount_sar::text,${at('s.effective_at')},s.reason,s.reference FROM share_entries s JOIN members m ON m.id=s.member_id ORDER BY s.created_at,s.id`},
 audit:{head:['الوقت','المنفذ','الإجراء','النوع','المعرف','التفاصيل'],sql:`SELECT ${at('a.created_at')},m.name,a.action,a.entity_type,a.entity_id,a.details::text FROM audit_events a LEFT JOIN members m ON m.id=a.actor_id ORDER BY a.id DESC LIMIT 10000`},
 attendance:{entity:"SELECT id FROM meetings WHERE id=$1 AND status='held'",head:['رقم العضوية','الاسم','الرد على الدعوة','الحضور الفعلي'],sql:"SELECT m.member_no,m.name,i.response,CASE WHEN a.present THEN 'حاضر' WHEN a.present=false THEN 'غائب' ELSE '' END FROM meeting_invites i JOIN members m ON m.id=i.member_id LEFT JOIN attendance a ON a.meeting_id=i.meeting_id AND a.member_id=i.member_id WHERE i.meeting_id=$1 ORDER BY m.member_no"},
 ballots:{entity:"SELECT id FROM polls WHERE id=$1 AND status='closed'",head:['رقم العضوية','الاسم','الاختيار','وقت التصويت'],sql:`SELECT m.member_no,m.name,o.label,${at('v.cast_at')} FROM eligible_voters e JOIN members m ON m.id=e.member_id LEFT JOIN votes v ON v.poll_id=e.poll_id AND v.member_id=e.member_id LEFT JOIN poll_options o ON o.poll_id=v.poll_id AND o.id=v.option_id WHERE e.poll_id=$1 ORDER BY m.member_no`}
};
export async function exportReport(auth,token,kind,id=null){
 return authorized(auth,token,{role:'admin',fresh:true},async(c,member)=>{
  const r=Object.hasOwn(reports,kind)?reports[kind]:null;if(!r)throw new AppError('not_found',404);
  let entity=null;if(r.entity){entity=shape({id:v.id})({id}).id;await need(c,r.entity,[entity]);}
  const data=(await rows(c,r.sql,entity?[entity]:[])).map(x=>Object.values(x));
  await c.query('INSERT INTO exports(actor_id,kind,entity_id,row_count) VALUES($1,$2,$3,$4)',[member.id,kind,entity,data.length]);await audit(c,member,'export.created',kind,entity,{rows:data.length});
  return {csv:toCsv([r.head,...data]),filename:`abyar-${kind}-${new Date().toISOString().slice(0,10)}.csv`};
 });
}
