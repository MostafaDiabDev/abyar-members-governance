import Link from 'next/link';
import {portalSession} from '../../src/server/portal.mjs';
import Logout from '../../src/ui/navigation.jsx';
export const dynamic='force-dynamic';
const sections=[['dashboard','الرئيسية'],['polls','التصويت والاستطلاعات'],['meetings','الاجتماعات'],['minutes','المحاضر والقرارات'],['portfolio','مساهماتي'],['documents','المستندات'],['news','الأخبار'],['notifications','الإشعارات'],['profile','ملفي الشخصي'],['security','أمان الحساب']];
export default async function Layout({children}){
 const {member}=await portalSession();
 return <div className="shell"><aside><Link className="brand" href="/dashboard">أبيار<span>منصة الأعضاء</span></Link><nav aria-label="القائمة الرئيسية">{sections.map(([path,label])=><Link key={path} href={'/'+path}>{label}</Link>)}{member.isAdmin&&<Link href="/admin">لوحة الإدارة</Link>}</nav><Logout/></aside><main className="workspace"><header><span>منصة الأعضاء والحوكمة</span><span>{member.isAdmin?'المدير العام · عضو مجلس':member.isBoard?'عضو مجلس الإدارة':'عضو'}</span></header>{children}</main></div>
}
