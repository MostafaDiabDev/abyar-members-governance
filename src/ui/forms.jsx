'use client';
import {createContext,useCallback,useContext,useEffect,useId,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
const Ctx=createContext(null),offline={error:'تعذر الاتصال بالخادم. لم يُؤكد تنفيذ العملية؛ حدّث الصفحة للتحقق.'};
const send=(url,body)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
function Modal({title,onClose,children,label}){
 const ref=useRef(null),id=useId();
 useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.open&&d.close();},[]);
 return <dialog ref={ref} aria-labelledby={id} onCancel={e=>{e.preventDefault();onClose();}}><div className="dialog-head"><h2 id={id}>{title}</h2><button type="button" className="icon" aria-label={label||'إغلاق'} onClick={onClose}>×</button></div>{children}</dialog>;
}
// Provides call(): performs a request and, when the server asks for fresh proof of identity, collects it and repeats the request once.
export function Interactions({children}){
 const [toast,setToast]=useState(null),[proof,setProof]=useState(null),timer=useRef();
 const say=useCallback((text,tone='good')=>{clearTimeout(timer.current);setToast({text,tone});timer.current=setTimeout(()=>setToast(null),6000);},[]);
 const call=useCallback(async(request,raw)=>{
  try{
   let r=await request();
   if(r.status===428){const ok=await new Promise(resolve=>setProof({resolve}));setProof(null);if(!ok)return {error:'لم يُنفذ الإجراء: لم يكتمل تأكيد الهوية.'};r=await request();}
   if(r.status===401){location.replace('/login');return {error:'انتهت الجلسة.'};}
   return raw&&r.ok?r:await r.json();
  }catch{setProof(null);return offline;}
 },[]);
 return <Ctx.Provider value={{call,say}}>{children}{proof&&<StepUp done={proof.resolve}/>}<div className="toast-area" role="status" aria-live="polite">{toast&&<div className={'toast '+toast.tone}>{toast.text}<button className="icon" aria-label="إخفاء التنبيه" onClick={()=>setToast(null)}>×</button></div>}</div></Ctx.Provider>;
}
const proofText={password:'أدخل كلمة المرور الحالية لتأكيد هويتك.',totp:'أدخل الرمز الحالي من تطبيق المصادقة.',phone:'أرسلنا رمزاً إلى جوالك المسجل.',email:'أدخل الآن الرمز المرسل إلى بريدك المسجل.'};
function StepUp({done}){
 const [stage,setStage]=useState(null),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true),started=useRef(false);
 useEffect(()=>{if(started.current)return;started.current=true;send('/api/auth/stepup',{}).then(async r=>{const d=await r.json();if(r.ok)setStage(d.stage);else setError('تعذر بدء التحقق. انتظر قليلاً ثم حاول مجدداً.');}).catch(()=>setError(offline.error)).finally(()=>setBusy(false));},[]);
 async function submit(e){e.preventDefault();e.stopPropagation();setBusy(true);setError('');try{const r=await send('/api/auth/stepup-check',stage==='password'?{password:code}:{code}),d=await r.json();setCode('');if(!r.ok)setError(stage==='password'?'كلمة المرور غير صحيحة أو تجاوزت حد المحاولات.':'رمز غير صحيح أو منتهٍ.');else if(d.stage==='done')done(true);else setStage(d.stage);}catch{setError(offline.error);}finally{setBusy(false);}}
 return <Modal title="تأكيد الهوية" onClose={()=>done(false)}><p>هذا إجراء حساس. نؤكد هويتك مجدداً ثم ننفذه مباشرة.</p>{stage&&<form onSubmit={submit}><label htmlFor="proof">{proofText[stage]}</label><input id="proof" key={stage} dir="ltr" autoFocus type={stage==='password'?'password':'text'} inputMode={stage==='password'?undefined:'numeric'} autoComplete={stage==='password'?'current-password':'one-time-code'} maxLength={stage==='password'?256:6} pattern={stage==='password'?undefined:'[0-9]{6}'} required value={code} onChange={e=>setCode(e.target.value)}/><button disabled={busy}>{busy?'جاري التحقق…':'تأكيد'}</button></form>}{busy&&!stage&&<p role="status">جاري بدء التحقق…</p>}{error&&<p role="alert" className="alert">{error}</p>}</Modal>;
}
function Field({f,error,value,onChange}){
 const id=useId(),p={id,name:f.name,required:f.required!==false&&f.type!=='checkbox','aria-invalid':!!error||undefined,'aria-describedby':[f.hint&&id+'h',error&&id+'e'].filter(Boolean).join(' ')||undefined,value:value??'',onChange:e=>onChange(e.target.value),dir:f.dir,maxLength:f.max,minLength:f.min,autoComplete:f.autoComplete};
 if(f.type==='checkbox')return <div className="field check"><input id={id} type="checkbox" checked={value===true} onChange={e=>onChange(e.target.checked)}/><label htmlFor={id}>{f.label}</label></div>;
 if(f.type==='checks')return <fieldset className="field"><legend>{f.label}</legend>{f.options.length?f.options.map(o=><label className="option" key={o.value}><input type="checkbox" checked={(value||[]).includes(o.value)} onChange={e=>onChange(e.target.checked?[...(value||[]),o.value]:value.filter(x=>x!==o.value))}/>{o.label}</label>):<p className="hint">{f.none||'لا توجد خيارات متاحة.'}</p>}</fieldset>;
 return <div className="field"><label htmlFor={id}>{f.label}{f.required===false&&<span className="optional"> (اختياري)</span>}</label>
  {f.type==='select'?<select {...p}><option value="" disabled={p.required}>{f.placeholder||'اختر'}</option>{f.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:f.type==='textarea'?<textarea {...p} rows={f.rows||4}/>:f.type==='file'?<input id={id} name={f.name} type="file" required accept={f.accept} aria-describedby={p['aria-describedby']} onChange={e=>onChange(e.target.files[0])}/>:<input {...p} type={f.type||'text'} inputMode={f.inputMode}/>}
  {f.hint&&<p className="hint" id={id+'h'}>{f.hint}</p>}{error&&<p className="field-error" id={id+'e'}>{error}</p>}</div>;
}
const visible=(f,v)=>!f.showIf||Object.entries(f.showIf).every(([k,x])=>[].concat(x).includes(v[k]));
const resolvedField=(f,v)=>f.optionsBy?{...f,options:f.optionsBy.choices[v[f.optionsBy.field]]||[]}:f;
export function ActionForm({action,upload,fields,hidden={},submit='حفظ',success='تم الحفظ',next,onDone,reset=true,danger}){
 const init=()=>Object.fromEntries(fields.map(f=>[f.name,f.value??(f.type==='checkbox'?false:f.type==='checks'?[]:'')]));
 const {call,say}=useContext(Ctx),router=useRouter(),[v,setV]=useState(init),[errors,setErrors]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[round,setRound]=useState(0),form=useRef(null);
 async function go(e){e.preventDefault();e.stopPropagation();setBusy(true);setErrors({});setError('');
  const body={...hidden};for(const f of fields)if(visible(f,v)&&!f.local){if(f.optionsBy&&!resolvedField(f,v).options.some(o=>o.value===v[f.name])){setBusy(false);setError('اختر مكلفاً من الفئة المؤهلة.');return;}body[f.name]=v[f.name];}
  const d=await call(()=>{if(!upload)return send('/api/actions/'+action,body);const fd=new FormData();for(const [k,x] of Object.entries(body))if(x!==''&&x!==undefined&&x!==null)fd.append(k,x);return fetch('/api/files',{method:'POST',body:fd});});
  setBusy(false);
  if(d.error){setErrors(d.fields||{});setError(d.error);requestAnimationFrame(()=>form.current?.querySelector('[aria-invalid]')?.focus());return;}
  if(d.relogin){setV(init());location.replace('/login');return;}
  say(d.scan==='pending'?'رُفع الملف وهو محجوز حتى يكتمل فحصه.':success);if(reset){setV(init());setRound(round+1);}onDone?.(d);if(next)router.push(next.replace('{id}',d.id||''));router.refresh();
 }
 return <form ref={form} onSubmit={go} key={round} noValidate={false}>{fields.filter(f=>visible(f,v)).map(f=><Field key={f.name} f={resolvedField(f,v)} error={errors[f.name]} value={v[f.name]} onChange={x=>setV(o=>{const next={...o,[f.name]:x};for(const target of fields)if(target.optionsBy?.field===f.name)next[target.name]='';return next;})}/>)}{error&&<p role="alert" className="alert">{error}</p>}<button className={danger?'danger':''} disabled={busy}>{busy?'جاري التنفيذ…':submit}</button></form>;
}
// Opens any ActionForm in a dialog; with no fields it is a confirmation.
export function DialogForm({label,title,text,tone='',...form}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={tone} onClick={()=>setOpen(true)}>{label}</button>{open&&<Modal title={title||label} onClose={()=>setOpen(false)}>{text&&<p>{text}</p>}<ActionForm {...form} fields={form.fields||[]} submit={form.submit||label} danger={tone.includes('danger')} onDone={()=>setOpen(false)}/></Modal>}</>;
}
export function ActionButton({action,body={},label,success='تم',tone='secondary small'}){
 const {call,say}=useContext(Ctx),router=useRouter(),[busy,setBusy]=useState(false);
 return <button type="button" className={tone} disabled={busy} onClick={async()=>{setBusy(true);const d=await call(()=>send('/api/actions/'+action,body));setBusy(false);say(d.error||success,d.error?'bad':'good');router.refresh();}}>{busy?'لحظة…':label}</button>;
}
export function Rescan({id}){const {call,say}=useContext(Ctx),router=useRouter();return <button type="button" className="secondary small" onClick={async()=>{const d=await call(()=>{const f=new FormData();f.append('purpose','rescan');f.append('id',id);return fetch('/api/files',{method:'POST',body:f});});say(d.error||'اكتمل الفحص',d.error?'bad':'good');router.refresh();}}>إعادة الفحص</button>;}
export function ExportButton({kind,id,label='تصدير CSV'}){
 const {call,say}=useContext(Ctx),[busy,setBusy]=useState(false);
 return <button type="button" className="secondary" disabled={busy} onClick={async()=>{setBusy(true);const r=await call(()=>send('/api/exports/'+kind,id?{id}:{}),true);setBusy(false);if(r.error){say(r.error,'bad');return;}const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download=r.headers.get('content-disposition').match(/filename="([^"]+)"/)[1];a.click();URL.revokeObjectURL(url);say('صُدّر التقرير وسُجلت العملية');}}>{busy?'جاري التصدير…':label}</button>;
}
export function ImportPanel({kind,title,back}){
 const {call,say}=useContext(Ctx),router=useRouter(),[file,setFile]=useState(null),[p,setP]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),id=useId();
 async function preview(e){e.preventDefault();setBusy(true);setError('');setP(null);const d=await call(()=>fetch('/api/imports/'+kind,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)},body:file}));setBusy(false);if(d.error)setError([d.error,...Object.values(d.fields||{})].join(' '));else setP(d);}
 async function commit(){setBusy(true);const d=await call(()=>send('/api/actions/imports.commit',{id:p.id}));setBusy(false);if(d.error){setError(d.error);return;}say(`استُورد ${d.rows} سجل`);setP(null);router.refresh();}
 return <><form onSubmit={preview} className="inline"><div className="field"><label htmlFor={id}>{title}</label><input id={id} type="file" accept=".csv,.xlsx" required onChange={e=>{setFile(e.target.files[0]);setP(null);}}/><p className="hint">CSV أو XLSX، حتى 1000 صف. <a href={'/api/imports/'+kind} download>تنزيل القالب</a></p></div><button disabled={busy||!file}>معاينة وتحقق</button></form>{error&&<p role="alert" className="alert">{error}</p>}
 {p&&<div className="preview"><p role="status">{p.errors?`${p.errors} من ${p.total} صفوف تحتوي أخطاء. صحح الملف وأعد رفعه؛ لم يُحفظ شيء.`:`${p.total} صف سليم وجاهز للاعتماد. لم يُحفظ شيء بعد.`}</p><div className="table-wrap" tabIndex={0} role="region" aria-label="معاينة الاستيراد"><table><thead><tr><th scope="col">السطر</th>{p.columns.map(c=><th scope="col" key={c.k}>{c.label}</th>)}<th scope="col">النتيجة</th></tr></thead><tbody>{p.rows.map(r=><tr key={r.line} className={r.errors.length?'bad-row':''}><td data-label="السطر">{r.line}</td>{p.columns.map(c=><td data-label={c.label} key={c.k}><bdi>{r.raw[c.k]}</bdi></td>)}<td data-label="النتيجة">{r.errors.length?r.errors.join('، '):'سليم'}</td></tr>)}</tbody></table></div>{!p.errors&&<button disabled={busy} onClick={commit}>اعتماد استيراد {p.total} صف</button>}</div>}</>;
}
export function Attendance({id,people}){
 const {call,say}=useContext(Ctx),router=useRouter(),[v,setV]=useState(Object.fromEntries(people.map(p=>[p.id,p.present===null?'':String(p.present)]))),[busy,setBusy]=useState(false);
 async function save(e){e.preventDefault();setBusy(true);const records=Object.entries(v).filter(([,x])=>x!=='').map(([memberId,x])=>({memberId,present:x==='true'}));const d=await call(()=>send('/api/actions/meetings.attendance',{id,records}));setBusy(false);say(d.error||'حُفظ الحضور',d.error?'bad':'good');router.refresh();}
 return <form onSubmit={save} className="wide"><div className="attendance">{people.map(p=><fieldset key={p.id}><legend>{p.name}<span className="hint"> · {p.rsvp}</span></legend>{[['true','حاضر'],['false','غائب']].map(([x,l])=><label key={x} className="option"><input type="radio" name={p.id} checked={v[p.id]===x} onChange={()=>setV(o=>({...o,[p.id]:x}))}/>{l}</label>)}</fieldset>)}</div><button disabled={busy||!Object.values(v).some(Boolean)}>{busy?'جاري الحفظ…':'حفظ الحضور'}</button></form>;
}
export function VerifyContact({id,channel}){
 const {call,say}=useContext(Ctx),router=useRouter(),[code,setCode]=useState(''),[error,setError]=useState(''),f=useId();
 return <form onSubmit={async e=>{e.preventDefault();const d=await call(()=>send('/api/actions/identity.verify_contact',{id,code}));setCode('');if(d.error||!d.verified)setError(d.error||'رمز غير صحيح أو منتهٍ.');else{say('تم التحقق وأُرسل الطلب للاعتماد');router.refresh();}}}><label htmlFor={f}>الرمز المرسل إلى {channel==='phone'?'الجوال الجديد':'البريد الجديد'}</label><input id={f} dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={e=>setCode(e.target.value)}/><button>تحقق</button>{error&&<p role="alert" className="alert">{error}</p>}</form>;
}
