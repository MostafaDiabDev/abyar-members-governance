import {load} from '../../../../src/server/portal.mjs';
import {rows} from '../../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Badge,dateTime} from '../../../../src/ui/kit.jsx';
import {ImportPanel} from '../../../../src/ui/forms.jsx';
import * as L from '../../../../src/domain/labels.mjs';
const kind={members:'الأعضاء',shares:'المساهمات',audit:'سجل التدقيق',ballots:'أصوات مسماة',attendance:'حضور اجتماع'};
export default async function Page(){const {data:d}=await load('admin',async c=>({imports:await rows(c,'SELECT i.id,i.kind,i.filename,i.row_count,i.error_count,i.status,i.created_at,m.name FROM imports i JOIN members m ON m.id=i.actor_id ORDER BY i.created_at DESC LIMIT 50'),exports:await rows(c,'SELECT e.id,e.kind,e.row_count,e.created_at,m.name FROM exports e JOIN members m ON m.id=e.actor_id ORDER BY e.created_at DESC LIMIT 50')}));
 return <><PageHead title="الاستيراد والتصدير" sub="يُراجع الملف كاملاً قبل الحفظ، ثم يُعتمد كله أو لا يُحفظ منه شيء."/><Panel title="استيراد الأعضاء"><ImportPanel kind="members" title="ملف الأعضاء"/></Panel><Panel title="استيراد المساهمات"><ImportPanel kind="shares" title="ملف الحركات"/></Panel>
 <Panel title="سجل الاستيراد"><Table caption="سجل الاستيراد" empty="لا توجد عمليات استيراد" head={['الملف','البيانات','الصفوف','الأخطاء','الحالة','المنفذ','الوقت']} rows={d.imports.map(i=>({key:i.id,cells:[<bdi key="f">{i.filename||'—'}</bdi>,kind[i.kind],i.row_count,i.error_count,<Badge key="b" of={L.importStatus[i.status]}/>,i.name,dateTime(i.created_at)]}))}/></Panel><Panel title="سجل التصدير"><Table caption="سجل التصدير" empty="لا توجد عمليات تصدير" head={['التقرير','الصفوف','المنفذ','الوقت']} rows={d.exports.map(e=>({key:e.id,cells:[kind[e.kind],e.row_count,e.name,dateTime(e.created_at)]}))}/></Panel></>;}
