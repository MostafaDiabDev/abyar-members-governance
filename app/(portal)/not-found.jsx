import Link from 'next/link';
export default function NotFound(){return <section className="panel"><h1>الصفحة غير متاحة</h1><p>العنصر غير موجود، أو ليس ضمن صلاحيات حسابك.</p><Link href="/dashboard">العودة إلى الرئيسية</Link></section>;}
