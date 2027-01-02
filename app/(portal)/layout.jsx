import Link from 'next/link';
import {portalSession} from '../../src/server/portal.mjs';
import Logout,{Sidebar} from '../../src/ui/navigation.jsx';
import {ThemeToggle} from '../../src/ui/preferences.jsx';
import {Interactions} from '../../src/ui/forms.jsx';
export const dynamic='force-dynamic';
export default async function Layout({children}){
 const {member,auth,token,cfg}=await portalSession();
 const n=member.isTechnical?{}:await auth.withMember(token,async c=>(await c.query(`SELECT (SELECT count(*)::int FROM notifications WHERE member_id=$1 AND read_at IS NULL) AS unread,
  (SELECT count(*)::int FROM identity_requests WHERE status='pending' AND expires_at>now() AND subject_id<>$1 AND requested_by<>$1 AND $2) AS approvals,
  (SELECT count(*)::int FROM support_requests WHERE status<>'resolved' AND $3) AS support`,[member.id,member.isBoard,member.isAdmin])).rows[0])||{};
 const groups=member.isTechnical?[{items:[['/technical','إعداد المنصة']]}]:[
  {items:[['/dashboard','الرئيسية']]},
  {title:'الحوكمة',items:[['/polls','التصويت والاستطلاعات'],['/meetings','الاجتماعات'],['/minutes','المحاضر والقرارات'],...(member.isBoard?[['/approvals','طلبات الهوية',n.approvals],['/institution','مساحات المجلس']]:[])]},
  {title:'عضويتي',items:[['/portfolio','مساهماتي'],['/documents','المستندات'],['/news','الأخبار'],['/support','الدعم']]},
  ...(member.isAdmin?[{title:'الإدارة',items:[['/admin','نظرة عامة'],['/admin/institution','الإدارة المؤسسية'],['/admin/members','الأعضاء'],['/admin/shares','سجل المساهمات'],['/admin/polls','إدارة التصويت'],['/admin/meetings','إدارة الاجتماعات'],['/admin/minutes','المحاضر والقرارات'],['/admin/documents','إدارة المستندات'],['/admin/news','إدارة الأخبار'],['/admin/support','طلبات الدعم',n.support],['/admin/imports','الاستيراد والتصدير'],['/admin/audit','سجل التدقيق'],['/admin/settings','الإعدادات والسياسات']]}]:[])
 ];
 return <><a className="skip" href="#main">تجاوز إلى المحتوى</a><div className="shell"><Sidebar groups={groups} home={member.isTechnical?"/technical":"/dashboard"}/><div>
  {cfg.staging&&<div className="staging">بيئة اختبار · بيانات افتراضية وليست سجلات رسمية</div>}
  <header className="topbar"><span className="who"><strong>{member.name}</strong> · {member.isTechnical?'المسؤول التقني':member.isAdmin?'المدير العام، عضو مجلس الإدارة':member.isBoard?'عضو مجلس الإدارة':'عضو'}</span><nav aria-label="الحساب">{!member.isTechnical&&<Link href="/search">بحث</Link>}<ThemeToggle/>{!member.isTechnical&&<Link href="/notifications">الإشعارات{n.unread>0&&<> <span className="count">{n.unread}</span></>}</Link>}<Link href="/profile">ملفي</Link><Link href="/security">الأمان</Link><Logout/></nav></header>
  <main className="content" id="main"><Interactions>{children}</Interactions></main></div></div></>;
}
