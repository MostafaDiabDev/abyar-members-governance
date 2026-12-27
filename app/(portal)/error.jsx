'use client';
export default function Error({reset}){return <section className="panel" role="alert"><h1>تعذر تحميل الصفحة</h1><p>حدث خطأ مؤقت ولم تُفقد أي بيانات محفوظة.</p><button onClick={reset}>إعادة المحاولة</button></section>;}
