import Link from 'next/link';
import {notFound} from 'next/navigation';
import {portalSession} from '../../../src/server/portal.mjs';
import {listPolls} from '../../../src/server/voting.mjs';
const labels={meetings:'الاجتماعات',minutes:'المحاضر والقرارات',portfolio:'مساهماتي',documents:'المستندات',news:'الأخبار',notifications:'الإشعارات',profile:'ملفي الشخصي',polls:'التصويت والاستطلاعات'};
export default async function Page({params}){
 const {section}=await params;const {auth,token,member}=await portalSession();if(!labels[section])notFound();
 if(section==='polls'){const polls=await listPolls(auth,token)||[];return <><h1>{labels[section]}</h1><section className="panel">{polls.length?polls.map(p=><article className="poll" key={p.id}><h2><Link href={'/polls/'+p.id}>{p.title}</Link></h2><p>{p.description}</p><span>{p.audience==='board'?'مجلس الإدارة':'جميع الأعضاء'} · {p.own_option?'تم التصويت':p.status==='closed'?'مغلق':'منشور'}</span></article>):<p>لا توجد استطلاعات منشورة متاحة لحسابك.</p>}<p className="muted">اختر استطلاعاً للاطلاع على تفاصيله والمشاركة إذا كنت مؤهلاً.</p></section></>}
 if(section==='profile')return <><h1>{labels[section]}</h1><section className="panel"><h2>{member.name}</h2><p>رقم العضوية: {member.memberNo}</p><p>تحديث بيانات التحقق عن طريق الإدارة فقط.</p></section></>;
 if(section==='portfolio'){const rows=await auth.withMember(token,(c,m)=>c.query('SELECT sum(quantity_delta)::text AS shares, sum(amount_sar)::text AS amount FROM share_entries WHERE member_id=$1',[m.id]));return <><h1>مساهماتي</h1><section className="tiles"><article><h2>عدد الأسهم المسجل</h2><strong>{rows?.rows[0]?.shares??'غير متاح'}</strong></article><article><h2>قيمة المساهمات المسجلة</h2><strong>{rows?.rows[0]?.amount??'غير متاح'} ر.س</strong></article></section><p>للاطلاع فقط. استكمال سجل الحركات والشهادات ضمن المرحلة التالية.</p></>}
 return <><h1>{labels[section]}</h1><section className="panel"><h2>قيد التطوير</h2><p>تم تجهيز المسار وقاعدة البيانات لهذه الوحدة. لن تظهر بيانات أو إجراءات وهمية.</p></section></>
}
