import Link from 'next/link';
import {load} from '../../../../../src/server/portal.mjs';
import {rows} from '../../../../../src/server/modules/common.mjs';
import {disclosureEnabled,disclosureKinds,disclosureLabels} from '../../../../../src/server/modules/disclosures.mjs';
import {PageHead,Panel,Table,Pager,Ltr,num,Notice,Badge} from '../../../../../src/ui/kit.jsx';
import {DialogForm,ExportButton} from '../../../../../src/ui/forms.jsx';
import {UUID} from '../../../../../src/server/validate.mjs';
const kinds=disclosureKinds.map(value=>({value,label:disclosureLabels[value]}));
const ref={name:'reference',label:'مرجع اعتماد القيمة أو التصحيح',hint:'رقم القرار أو المستند المعتمد وتاريخه (لا تضع بيانات سرية)',max:300};
const amount={name:'amount',label:'القيمة المعتمدة',dir:'ltr',hint:'ريال أو نسبة مئوية وفق النوع. لا تستخدم فواصل الآلاف؛ حتى 4 منازل عشرية (2 للتوزيعات).'};
export default async function Page({searchParams}){
 const s=await searchParams,who=UUID.test(s.member||'')?s.member:null,page=Math.max(1,Math.min(100000,parseInt(s.page,10)||1)),size=30;
 const {data:d}=await load('admin',async c=>({enabled:await disclosureEnabled(c),people:await rows(c,'SELECT id,name,member_no FROM members WHERE member_no IS NOT NULL ORDER BY member_no'),
  list:await rows(c,`SELECT p.id,p.kind,p.amount::text,p.effective_on::text,p.period_year,p.reference,p.withdrawn,m.name,
   EXISTS(SELECT 1 FROM portfolio_disclosures n WHERE n.supersedes_id=p.id) AS revised,count(*) OVER()::int AS total
   FROM portfolio_disclosures p JOIN members m ON m.id=p.member_id WHERE $1::uuid IS NULL OR p.member_id=$1
   ORDER BY p.created_at DESC,p.id LIMIT $2 OFFSET $3`,[who,size,(page-1)*size])}));
 const people=d.people.map(p=>({value:p.id,label:p.name+' ('+p.member_no+')'}));
 return <><PageHead title="الإفصاحات المالية المعتمدة" back={['/admin/shares','سجل المساهمات']} sub="تسجل القيم المستندة إلى اعتماد خارجي فقط، دون احتساب التوزيعات أو تقييم الأسهم أو الملكية تلقائياً.">
 <ExportButton kind="disclosures" label="تصدير سجل الإفصاحات CSV"/>{d.enabled&&<DialogForm label="تسجيل إفصاح" action="disclosures.record" fields={[{name:'memberId',label:'العضو',type:'select',options:people},{name:'kind',label:'النوع',type:'select',options:kinds},{name:'effectiveOn',label:'تاريخ سريان القيمة',type:'date'},{name:'periodYear',label:'السنة المالية',dir:'ltr',showIf:{kind:'dividend'}},amount,ref]}/>}</PageHead>
 {!d.enabled&&<Notice>الإفصاحات متوقفة ولم تُعرض للأعضاء. لا تُفعّلها إلا بعد اعتماد سياسة الإفصاح ومصادر الأرقام. <Link href="/admin/settings">الإعدادات والسياسات</Link></Notice>}
 <Panel title="سجل الإفصاحات والتصحيحات"><form className="filters" method="get"><label>العضو<select name="member" defaultValue={who||''}><option value="">كل الأعضاء</option>{people.map(p=><option value={p.value} key={p.value}>{p.label}</option>)}</select></label><button>تصفية</button></form>
 <Table caption="الإفصاحات المعتمدة" empty="لا توجد إفصاحات مسجلة" head={['العضو','النوع','سريان القيمة','السنة المالية','القيمة','المرجع','الحالة','الإجراء']} rows={d.list.map(p=>({key:p.id,cells:[p.name,disclosureLabels[p.kind],<Ltr key="d">{p.effective_on}</Ltr>,p.period_year??'—',p.withdrawn?'—':<Ltr key="a">{num(p.amount)}{p.kind==='ownership'?' %':' SAR'}</Ltr>,p.reference,<Badge key="s" tone={p.revised?'neutral':p.withdrawn?'bad':'good'}>{p.revised?'مستبدل':p.withdrawn?'مسحوب':'الحالي'}</Badge>,d.enabled&&!p.revised&&<DialogForm key="r" label="تصحيح أو سحب" action="disclosures.revise" tone="secondary small" text="يُحفظ السجل السابق ويُضاف سجل جديد بنفس العضو والنوع والتاريخ. لا تعدل قيمة بلا اعتماد." hidden={{id:p.id}} fields={[{name:'withdrawn',label:'سحب الإفصاح؛ لا تدخل قيمة',type:'checkbox'}, {...amount,showIf:{withdrawn:false}},ref]}/>]}))}/>
 <Pager page={page} total={d.list[0]?.total||0} size={size} href={p=>'/admin/shares/disclosures?'+new URLSearchParams({...(who?{member:who}:{}),page:p})}/></Panel></>;
}
