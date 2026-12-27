import {load} from '../../../src/server/portal.mjs';
import {rows,one} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Stats,Empty,Ltr,num,money,date} from '../../../src/ui/kit.jsx';
import * as L from '../../../src/domain/labels.mjs';
export default async function Page(){
 const {data:d}=await load('member',async(c,m)=>({sum:await one(c,'SELECT sum(quantity_delta)::text AS q,sum(amount_sar)::text AS a,max(effective_at) AS last FROM share_entries WHERE member_id=$1',[m.id]),
  list:await rows(c,'SELECT id,kind,quantity_delta::text AS q,amount_sar::text AS a,effective_at,reason,reference,(sum(quantity_delta) OVER (ORDER BY created_at,id))::text AS bal FROM share_entries WHERE member_id=$1 ORDER BY created_at DESC,id DESC',[m.id]),
  docs:await rows(c,"SELECT v.id,d.title,d.category,v.published_at FROM documents d JOIN document_versions v ON v.document_id=d.id WHERE d.scope='private' AND d.owner_id=$1 AND d.status='published' AND v.published_at IS NOT NULL ORDER BY v.published_at DESC",[m.id])}));
 return <><PageHead title="مساهماتي" sub="للاطلاع فقط. لملاحظة على أي قيد، قدّم طلب تصحيح بيانات من صفحة الدعم."/>
 <Stats items={[{label:'إجمالي الأسهم المسجلة',value:<Ltr>{num(d.sum.q)}</Ltr>},{label:'إجمالي المساهمات (ر.س)',value:<Ltr>{num(d.sum.a)}</Ltr>},{label:'آخر حركة',value:date(d.sum.last)}]}/>
 <Panel title="سجل الحركات"><Table caption="حركات المساهمات" empty="لا توجد حركات مسجلة" head={['التاريخ','النوع','الأسهم','المبلغ','الرصيد بعد القيد','البيان','المرجع']} rows={d.list.map(e=>({key:e.id,cells:[date(e.effective_at),L.entryKind[e.kind],<Ltr key="q">{num(e.q)}</Ltr>,money(e.a),<Ltr key="b">{num(e.bal)}</Ltr>,e.reason,<Ltr key="r">{e.reference}</Ltr>]}))}/></Panel>
 <Panel title="الشهادات والمستندات الخاصة">{d.docs.length?<ul className="list">{d.docs.map(x=><li key={x.id}><div><h3><a href={'/api/files/'+x.id} download>{x.title}</a></h3><span className="note">{L.docCategory[x.category]} · {date(x.published_at)}</span></div></li>)}</ul>:<Empty title="لا توجد مستندات خاصة بحسابك"/>}</Panel></>;
}
