import Link from 'next/link';
import {portalSession} from '../../../src/server/portal.mjs';
import {listPolls} from '../../../src/server/voting.mjs';
import {PageHead,Panel,Table,Badge,dateTime} from '../../../src/ui/kit.jsx';
import * as L from '../../../src/domain/labels.mjs';
export default async function Page({searchParams}){
 const {auth,token}=await portalSession(),{view}=await searchParams,all=await listPolls(auth,token)||[],past=view==='past',list=all.filter(p=>(p.status==='published')!==past);
 return <><PageHead title="التصويت والاستطلاعات" sub="صوت واحد لكل عضو مؤهل. تُجمّد قائمة المؤهلين والخيارات عند النشر."/><nav className="row" aria-label="عرض"><Link className={'button '+(past?'secondary':'')} aria-current={past?undefined:'page'} href="/polls">الحالية</Link><Link className={'button '+(past?'':'secondary')} aria-current={past?'page':undefined} href="/polls?view=past">السابقة</Link></nav>
 <Panel><Table caption="التصويتات" empty={past?'لا توجد تصويتات سابقة':'لا توجد تصويتات منشورة حالياً'} head={['الموضوع','النوع','الفئة','يغلق','الحالة','مشاركتي']} rows={list.map(p=>({key:p.id,cells:[<Link key="l" href={'/polls/'+p.id}>{p.title}</Link>,L.pollKind[p.kind],L.audience[p.audience],dateTime(p.closes_at),<Badge key="b" of={L.pollStatus[L.pollPhase(p)]}/>,p.own_option?'شاركت':p.eligible?(p.open_now?'بانتظار صوتك':p.status==='published'?'لم يبدأ بعد':'لم تشارك'):'غير مؤهل']}))}/></Panel></>;
}
