'use client';
import {useState} from 'react';
export default function Security({enabled,passwordMode=false}){
 const [setup,setSetup]=useState(null),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function post(action,data){
  setBusy(true);setError('');try{const r=await fetch('/api/auth/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),d=await r.json();if(!r.ok){setError(d.error);return;}if(action==='enroll')setSetup(d);else{setSetup(null);location.replace('/login');}}catch{setError('تعذر الاتصال.');}finally{setBusy(false);}
 }
 return <section className="panel"><h2>تطبيق المصادقة</h2><p>{enabled?(passwordMode?'تطبيق المصادقة مفعل. يلزم رمزه بعد كلمة المرور في كل دخول.':'تطبيق المصادقة مفعل. يلزم رمزه بعد التحقق من الجوال والبريد في كل دخول.'):'طبقة أمان إضافية اختيارية. يجب إدخال رمز التطبيق في كل دخول بعد تفعيله.'}</p>
 {!enabled&&!setup&&<button disabled={busy} onClick={()=>post('enroll',{})}>تفعيل تطبيق المصادقة</button>}
 {setup&&<><p>امسح الرمز باستخدام التطبيق، أو أدخل المفتاح يدوياً. لا تشارك الرمز أو المفتاح.</p><img width="256" height="256" src={setup.qr} alt="رمز إقران تطبيق المصادقة"/><p className="secret" dir="ltr">{setup.secret}</p><form onSubmit={e=>{e.preventDefault();post('confirm-enrollment',{code});}}><label htmlFor="totp">رمز التطبيق الحالي</label><input dir="ltr" id="totp" maxLength={6} inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={e=>setCode(e.target.value)}/><button disabled={busy}>تأكيد التفعيل وإعادة الدخول</button></form></>}
 {enabled&&<p>إذا فقدت جهازك، تواصل مع الإدارة لاستعادة الوصول وفق الإجراء الموثق.</p>}{error&&<p role="alert" className="alert">{error} إذا انتهت مدة التحقق الحديث، سجّل الخروج وأعد الدخول.</p>}</section>
}
