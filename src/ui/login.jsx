'use client';
import {useEffect,useState} from 'react';
const messages={start:['مرحباً بك','أدخل رقم الجوال المسجل لدى الإدارة.'],phone:['التحقق من الجوال','أدخل رمز التحقق الذي وصلك على جوالك.'],email:['التحقق من البريد','أدخل الرمز المرسل إلى بريدك المسجل.'],totp:['تطبيق المصادقة','أدخل الرمز الحالي من تطبيق المصادقة المرتبط بحسابك.']};
export default function Login(){
 const [stage,setStage]=useState('start'),[value,setValue]=useState(''),[busy,setBusy]=useState(true),[error,setError]=useState('');
 useEffect(()=>{fetch('/api/auth/status',{cache:'no-store'}).then(r=>r.json()).then(d=>{if(d.error)setError(d.error);else if(d.stage==='complete')location.replace('/dashboard');else setStage(d.stage||'start');}).catch(()=>setError('الخدمة غير متاحة حالياً.')).finally(()=>setBusy(false));},[]);
 async function submit(e){e.preventDefault();setBusy(true);setError('');try{
  const r=await fetch('/api/auth/'+(stage==='start'?'start':'check'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(stage==='start'?{phone:value}:{code:value})});
  const d=await r.json();if(!r.ok){setError(d.error);return;}if(d.stage==='complete'){location.replace('/dashboard');return;}setStage(d.stage);setValue('');
 }catch{setError('تعذر الاتصال. حاول مجدداً.');}finally{setBusy(false);}}
 async function restart(){setBusy(true);try{const r=await fetch('/api/auth/restart',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error();setStage('start');setValue('');setError('');}catch{setError('تعذر إعادة المحاولة.');}finally{setBusy(false);}}
 return <section className="login-card"><div className="small-brand">أبيار</div><div className="steps" aria-hidden="true">{['start','phone','email','totp'].map((s,i)=><i key={s} className={i<=['start','phone','email','totp'].indexOf(stage)?'on':''}/>)}</div><h2>{messages[stage][0]}</h2><p>{messages[stage][1]}</p>
 <form onSubmit={submit}><label htmlFor="credential">{stage==='start'?'رقم الجوال':'رمز التحقق'}</label><input id="credential" key={stage} dir="ltr" inputMode={stage==='start'?'tel':'numeric'} autoComplete={stage==='start'?'tel':'one-time-code'} placeholder={stage==='start'?'+966 5X XXX XXXX':'000000'} value={value} onChange={e=>setValue(e.target.value)} required maxLength={stage==='start'?24:6}/><button disabled={busy} type="submit">{busy?'جاري التحقق…':'متابعة'}</button></form>
 {error&&<p role="alert" className="alert">{error}</p>}{stage!=='start'&&<button className="secondary" disabled={busy} onClick={restart}>البدء من جديد</button>}<p className="muted">الدخول للأعضاء المسجلين فقط. للاستعادة، تواصل مع الإدارة عبر القناة المعتمدة.</p></section>
}
