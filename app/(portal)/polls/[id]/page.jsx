import {notFound} from 'next/navigation';
import {portalSession} from '../../../../src/server/portal.mjs';
import {pollDetail} from '../../../../src/server/voting.mjs';
import Ballot from '../../../../src/ui/ballot.jsx';
import {PageHead,Panel,Badge,Facts,Notice,Tally,dateTime} from '../../../../src/ui/kit.jsx';
import * as L from '../../../../src/domain/labels.mjs';
export default async function Page({params}){
 const {auth,token}=await portalSession(),p=await pollDetail(auth,token,(await params).id);if(!p)notFound();const s=p.result?.snapshot;
 return <><PageHead title={p.title} back={['/polls','التصويت والاستطلاعات']}><Badge of={L.pollStatus[L.pollPhase(p)]}/></PageHead>
 {p.status==='cancelled'&&<Notice tone="bad">أُلغي هذا التصويت. السبب: {p.cancellation_reason}</Notice>}
 <div className="columns"><div className="stack"><Panel>{p.description&&<p className="prose">{p.description}</p>}<Facts items={[['النوع',L.pollKind[p.kind]],['الفئة',L.audience[p.audience]],['يفتح',dateTime(p.opens_at)],['يغلق',dateTime(p.closes_at)]]}/></Panel>
 <Panel title="صوتك">{p.own_option?<Notice tone="good">سُجل صوتك: {p.options.find(o=>o.id===p.own_option)?.label}. لا يمكن تعديله.</Notice>:p.eligible&&p.open_now?<Ballot pollId={p.id} options={p.options}/>:<p>{!p.eligible?'لست ضمن قائمة المؤهلين المجمّدة عند نشر هذا التصويت.':p.status==='published'?'لم يفتح التصويت بعد.':'انتهى التصويت ولم تسجل صوتاً.'}</p>}</Panel>
 {p.status==='closed'&&<Panel title="النتيجة" action={s?.outcome&&<Badge of={L.outcome[s.outcome]}/>}>{s?<><Tally snapshot={s}/><p className="note">شارك {s.voted} من {s.eligible} مؤهلاً{s.outcome?` · النصاب المطلوب ${s.required} والمحتسب ${s.participation}`:''} · {p.result.certified_at?'مصادق عليها':'بانتظار المصادقة'}</p></>:<p>لم تُعتمد سياسة إعلان النتائج للأعضاء بعد. تُحفظ النتيجة لدى الإدارة.</p>}</Panel>}</div>
 <div className="stack"><Panel title="المستندات الداعمة">{p.documents.length?<ul className="list">{p.documents.map(d=><li key={d.id}><div><h3><a href={'/api/files/'+d.id} download>{d.title}</a></h3><span className="note">النسخة {d.version} · {d.filename}</span></div></li>)}</ul>:<p className="note">لا توجد مستندات مرفقة.</p>}</Panel>
 {p.rule&&<Panel title="قاعدة الاحتساب"><Facts items={[['القاعدة',p.rule.label],['النصاب',<bdi key="q" dir="ltr">{p.rule.quorum_numerator}/{p.rule.quorum_denominator}</bdi>],['الممتنع',p.rule.abstention_counts_for_quorum?'يُحتسب ضمن النصاب':'لا يُحتسب ضمن النصاب'],['الموافقة','أصوات «موافق» أكثر من «غير موافق»']]}/></Panel>}</div></div></>;
}
