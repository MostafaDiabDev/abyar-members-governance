import {load} from '../../../../src/server/portal.mjs';
import {rows} from '../../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Pager,dateTime} from '../../../../src/ui/kit.jsx';
import {ExportButton} from '../../../../src/ui/forms.jsx';
import * as L from '../../../../src/domain/labels.mjs';
const areas=['member','identity','poll','vote','rule','resolution','meeting','document','ledger','news','support','import','export','setting','session','login','totp','stepup','action'];
export default async function Page({searchParams}){
 const s=await searchParams,area=areas.includes(s.area)?s.area:'',day=/^\d{4}-\d{2}-\d{2}$/.test(s.from||'')&&!isNaN(Date.parse(s.from))?s.from:'',page=Math.max(1,parseInt(s.page)||1),size=50;
 const {data}=await load('admin',c=>rows(c,`SELECT a.id::text,a.action,a.entity_type,a.entity_id,a.details,a.created_at,m.name,count(*) OVER()::int AS total FROM audit_events a LEFT JOIN members m ON m.id=a.actor_id WHERE ($1='' OR a.action LIKE $1||'.%') AND ($2='' OR a.created_at>=(nullif($2,'')||'T00:00:00+03:00')::timestamptz) ORDER BY a.id DESC LIMIT ${size} OFFSET $3`,[area,day,(page-1)*size]));
 return <><PageHead title="سجل التدقيق" sub="سجل بالإضافة فقط. لا يمكن تعديله من المنصة."><ExportButton kind="audit"/></PageHead><Panel><form className="filters" method="get"><label>المجال<select name="area" defaultValue={area}><option value="">الكل</option>{areas.map(a=><option key={a} value={a}>{L.auditArea(a+'.')}</option>)}</select></label><label>من تاريخ<input type="date" name="from" defaultValue={day}/></label><button>تصفية</button></form>
 <Table caption="سجل التدقيق" empty="لا توجد أحداث مطابقة" head={['الوقت','المنفذ','الإجراء','التفاصيل']} rows={data.map(a=>({key:a.id,cells:[dateTime(a.created_at),a.name||'النظام',`${L.auditArea(a.action)}: ${L.auditVerb(a.action)}`,a.details.reason||(Object.keys(a.details).length?<details key="d"><summary>عرض</summary><code dir="ltr">{JSON.stringify(a.details)}</code></details>:'—')]}))}/><Pager page={page} total={data[0]?.total||0} size={size} href={p=>'/admin/audit?'+new URLSearchParams({area,from:day,page:p})}/></Panel></>;
}
