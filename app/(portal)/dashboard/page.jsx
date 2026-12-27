import Link from 'next/link';
import {portalSession} from '../../../src/server/portal.mjs';
import {listPolls} from '../../../src/server/voting.mjs';
export default async function Page(){
 const {auth,token,member}=await portalSession(), polls=await listPolls(auth,token)||[];
 return <><h1>أهلاً، {member.name}</h1><p>مرحباً بك في بوابة أعضاء أبيار.</p><section className="tiles"><article><h2>التصويتات المنشورة</h2><strong>{polls.filter(p=>p.status==='published').length}</strong><Link href="/polls">عرض الاستطلاعات</Link></article><article><h2>رقم العضوية</h2><strong>{member.memberNo}</strong><Link href="/profile">الملف الشخصي</Link></article><article><h2>أمان الحساب</h2><strong>{member.totpEnabled?'مفعّل':'تحقق مزدوج'}</strong><Link href="/security">إدارة المصادقة</Link></article></section><section className="panel"><h2>الاجتماعات والمساهمات</h2><p>هذه الوحدات قيد التطوير ضمن الإصدار الأول.</p></section></>
}
