import Link from 'next/link';
import {load} from '../../../../../src/server/portal.mjs';
import {rows,need,audit,one} from '../../../../../src/server/modules/common.mjs';
import {UUID} from '../../../../../src/server/validate.mjs';
import {AppError} from '../../../../../src/server/errors.mjs';
import {PageHead,Panel,Table,Facts,Badge,Ltr,num,date,dateTime} from '../../../../../src/ui/kit.jsx';
import {DialogForm} from '../../../../../src/ui/forms.jsx';
import * as L from '../../../../../src/domain/labels.mjs';
const reason=[{name:'reason',label:'السبب',type:'textarea',max:500}];
export default async function Page({params}){
 const {id}=await params,{member,data:d}=await load('admin',async(c,u)=>{if(!UUID.test(id))throw new AppError('not_found',404);
  const m=await need(c,'SELECT id,member_no,name,phone,email,status,is_board,is_admin,joined_at,totp_secret IS NOT NULL AS totp FROM members WHERE id=$1',[id]);
  if(id!==u.id)await audit(c,u,'member.viewed','member',id); // access to another person's record is itself recorded
  return {m,sum:await one(c,'SELECT sum(quantity_delta)::text AS q,sum(amount_sar)::text AS a FROM share_entries WHERE member_id=$1',[id]),sessions:(await one(c,'SELECT count(*)::int AS n FROM sessions s JOIN members m ON m.id=s.member_id WHERE member_id=$1 AND revoked_at IS NULL AND expires_at>now() AND s.auth_version=m.auth_version',[id])).n,
   log:await rows(c,"SELECT a.id::text,a.action,a.details,a.created_at,m.name FROM audit_events a LEFT JOIN members m ON m.id=a.actor_id WHERE (a.entity_type='member' AND a.entity_id=$1::text) OR (a.entity_type='identity_request' AND a.details->>'subject'=$1::text) ORDER BY a.id DESC LIMIT 30",[id])};}),{m}=d,self=m.id===member.id;
 return <><PageHead title={m.name} back={['/admin/members','الأعضاء']}><Badge of={L.memberStatus[m.status]}/><DialogForm label="تعديل البيانات" tone="secondary" submit="حفظ" action="members.update" hidden={{id}} reset={false} fields={[{name:'memberNo',label:'رقم العضوية',value:m.member_no,dir:'ltr',max:30},{name:'name',label:'الاسم',value:m.name,max:150},{name:'joinedOn',label:'تاريخ الانضمام',type:'date',value:new Date(m.joined_at).toISOString().slice(0,10)}]}/></PageHead>
 <Panel title="البيانات"><Facts items={[['رقم العضوية',<Ltr key="n">{m.member_no}</Ltr>],['الصفة',m.is_admin?'المدير العام، عضو مجلس الإدارة':m.is_board?'عضو مجلس الإدارة':'عضو'],['الجوال',<Ltr key="p">{m.phone}</Ltr>],['البريد',<Ltr key="e">{m.email}</Ltr>],['الانضمام',date(m.joined_at)],['تطبيق المصادقة',m.totp?'مفعل':'غير مفعل'],['جلسات سارية',d.sessions],['الأسهم المسجلة',<Ltr key="q">{num(d.sum.q)}</Ltr>],['المساهمات (ر.س)',<Ltr key="a">{num(d.sum.a)}</Ltr>]]}/><p className="note">الجوال والبريد وتطبيق المصادقة لا تُعدل مباشرة. تُغير عبر <Link href="/approvals">طلب هوية</Link> يعتمده شخص آخر.</p></Panel>
 {!m.is_admin&&<Panel title="الصلاحيات والوصول"><div className="row">{m.status==='active'?<DialogForm label="إيقاف العضوية" tone="secondary danger" text="يفقد العضو الوصول فوراً. تبقى سجلاته وأصواته محفوظة." action="members.set_status" hidden={{id,status:'disabled'}} success="أُوقفت العضوية" fields={reason}/>:<DialogForm label="تفعيل العضوية" action="members.set_status" hidden={{id,status:'active'}} success="فُعلت العضوية" fields={reason}/>}
  {m.is_board?<DialogForm label="إزالة من المجلس" tone="secondary" text="يفقد الوصول إلى محتوى المجلس فوراً، ويُبلغ أعضاء المجلس." action="members.set_board" hidden={{id,isBoard:false}} fields={reason}/>:m.status==='active'&&<DialogForm label="إضافة إلى المجلس" tone="secondary" text="يطلع على محتوى المجلس ويشارك في تصويتاته القادمة، ويُبلغ أعضاء المجلس." action="members.set_board" hidden={{id,isBoard:true}} fields={reason}/>}
  <DialogForm label="إنهاء الجلسات" tone="secondary" action="members.revoke_sessions" hidden={{id}} success="أُنهيت الجلسات" fields={reason}/>
  {m.is_board&&m.status==='active'&&<DialogForm label="نقل صلاحية الإدارة إليه" tone="secondary" text="يحتاج اعتماد عضو مجلس ثالث. بعد التنفيذ تفقد صلاحية الإدارة وتبقى عضو مجلس." submit="تقديم الطلب" success="قُدم الطلب" action="identity.transfer_admin" hidden={{memberId:id}} fields={[...reason,{name:'evidence',label:'مرجع قرار النقل',max:200}]}/>}</div></Panel>}
 {self&&<p className="note">هذا حسابك. لا يمكن إيقافه أو إزالة صفته من المجلس.</p>}
 <Panel title="سجل التغييرات"><Table caption="سجل التغييرات" empty="لا توجد تغييرات مسجلة" head={['الوقت','الإجراء','المنفذ','السبب']} rows={d.log.map(a=>({key:a.id,cells:[dateTime(a.created_at),`${L.auditArea(a.action)}: ${L.auditVerb(a.action)}`,a.name||'—',a.details.reason||'—']}))}/></Panel></>;
}
