import {load} from '../../../src/server/portal.mjs';
import {rows} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Badge,Empty,Ltr,date} from '../../../src/ui/kit.jsx';
import * as L from '../../../src/domain/labels.mjs';
export default async function Page(){
 const {data:d}=await load('member',async c=>({minutes:await rows(c,"SELECT mv.id,mv.version,mv.created_at,v.id AS file,d.title,left(v.sha256,12) AS hash,minute_version_state(mv.id) AS state FROM minute_versions mv JOIN document_versions v ON v.id=mv.document_version_id JOIN documents d ON d.id=v.document_id WHERE v.published_at IS NOT NULL ORDER BY mv.created_at DESC"),resolutions:await rows(c,'SELECT id,title,body,reference,status,published_at FROM resolutions WHERE published_at IS NOT NULL ORDER BY published_at DESC')}));
 return <><PageHead title="المحاضر والقرارات" sub="كل اعتماد مرتبط بنسخة محددة من المحضر. أي تعديل يصدر كنسخة جديدة تُعرض للاعتماد من جديد."/>
 <Panel title="القرارات الرسمية">{d.resolutions.length?<ul className="list">{d.resolutions.map(r=><li key={r.id}><div><h3>{r.title}</h3><p className="prose">{r.body}</p><span className="note">رقم <Ltr>{r.reference}</Ltr> · صدر {date(r.published_at)}</span></div><Badge of={L.resolutionStatus[r.status]}/></li>)}</ul>:<Empty title="لا توجد قرارات منشورة"/>}</Panel>
 <Panel title="محاضر الاجتماعات"><Table caption="المحاضر" empty="لا توجد محاضر متاحة" head={['المحضر','النسخة','الحالة','بصمة الملف','']} rows={d.minutes.map(m=>({key:m.id,cells:[m.title,m.version,<Badge key="b" of={L.minuteState[m.state]}/>,<Ltr key="h">{m.hash}</Ltr>,<a key="a" href={'/api/files/'+m.file} download>تنزيل</a>]}))}/></Panel></>;
}
