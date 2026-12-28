import Link from 'next/link';
import {load} from '../../../src/server/portal.mjs';
import {searchPortal} from '../../../src/server/search.mjs';
import {PageHead,Panel,Empty,Badge} from '../../../src/ui/kit.jsx';
export default async function Page({searchParams}){
 const params=await searchParams,q=typeof params.q==='string'?params.q.trim().slice(0,100):'';
 const {data}=await load('member',(c,m)=>searchPortal(c,m,q));
 return <><PageHead title="البحث في المنصة" sub="البحث في العناوين المتاحة لحسابك فقط. لا تدخل أرقام الهوية أو كلمات المرور."/>
 <Panel><form className="filters" role="search" method="get"><label>كلمة البحث<input name="q" defaultValue={q} type="search" maxLength={100} minLength={2} required/></label><button>بحث</button></form>
 {data.length?<ul className="list">{data.map(r=><li key={r.type+r.id}><div><h3>{r.download?<a href={r.href} download>{r.title}</a>:<Link href={r.href}>{r.title}</Link>}</h3></div><Badge>{r.type}</Badge></li>)}</ul>:<Empty title={q.length>=2?'لا توجد نتائج متاحة':'أدخل حرفين على الأقل'}/>}</Panel></>;
}
