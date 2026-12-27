'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect,useState} from 'react';
export function Sidebar({groups,home}){
 const path=usePathname(),[open,setOpen]=useState(false);
 useEffect(()=>setOpen(false),[path]);
 useEffect(()=>{if(!open)return;const f=e=>e.key==='Escape'&&setOpen(false);addEventListener('keydown',f);return ()=>removeEventListener('keydown',f);},[open]);
 // The longest matching link is the current one, so /admin is not highlighted on /admin/members.
 const all=groups.flatMap(g=>g.items.map(i=>i[0])),active=all.filter(h=>path===h||path.startsWith(h+'/')).sort((a,b)=>b.length-a.length)[0];
 return <aside className={open?'open':''}><div className="aside-top"><Link className="brand" href={home}>أبيار<span>منصة الأعضاء والحوكمة</span></Link><button type="button" className="menu" aria-expanded={open} aria-controls="nav" onClick={()=>setOpen(!open)}>{open?'إغلاق':'القائمة'}</button></div>
 <nav id="nav" aria-label="القائمة الرئيسية">{groups.map(g=><div key={g.title||'main'} className="nav-group">{g.title&&<p>{g.title}</p>}{g.items.map(([href,label,count])=><Link key={href} href={href} aria-current={href===active?'page':undefined}>{label}{count>0&&<span className="count">{count}</span>}</Link>)}</div>)}</nav></aside>;
}
export default function Logout(){const [failed,setFailed]=useState(false);return <button className="link" onClick={async()=>{try{const r=await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error();location.replace('/login');}catch{setFailed(true);}}}>{failed?'تعذر الخروج، أعد المحاولة':'تسجيل الخروج'}</button>;}
