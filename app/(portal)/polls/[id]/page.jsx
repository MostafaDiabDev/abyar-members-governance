import {notFound} from 'next/navigation';
import Link from 'next/link';
import {portalSession} from '../../../../src/server/portal.mjs';
import {pollDetail} from '../../../../src/server/voting.mjs';
import Ballot from '../../../../src/ui/ballot.jsx';
export default async function Page({params}){const {id}=await params;const {auth,token}=await portalSession();const p=await pollDetail(auth,token,id);if(!p)notFound();return <><Link href="/polls">العودة إلى الاستطلاعات</Link><h1>{p.title}</h1><section className="panel"><p>{p.description}</p><p>{p.audience==='board'?'مجلس الإدارة':'جميع الأعضاء'}</p><p>ينتهي: {new Intl.DateTimeFormat('ar-SA',{dateStyle:'medium',timeStyle:'short',calendar:'gregory',timeZone:'Asia/Riyadh'}).format(new Date(p.closes_at))}</p>{p.own_option?<p role="status">تم تسجيل صوتك: {p.options.find(o=>o.id===p.own_option)?.label}</p>:p.eligible&&p.open_now?<Ballot pollId={p.id} options={p.options}/>:<p>التصويت غير متاح لحسابك في الوقت الحالي.</p>}</section></>}
