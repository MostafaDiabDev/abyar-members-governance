import {load} from '../../../src/server/portal.mjs';
import {rows} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,date} from '../../../src/ui/kit.jsx';
import * as L from '../../../src/domain/labels.mjs';
export default async function Page({searchParams}){
 const s=await searchParams,q=String(s.q||'').slice(0,100),cat=Object.hasOwn(L.docCategory,s.category||'')?s.category:'';
 const {data}=await load('member',(c,m)=>rows(c,"SELECT v.id,d.title,d.category,d.scope,v.version,v.published_at,ceil(v.bytes/1024.0)::int AS kb FROM documents d JOIN document_versions v ON v.document_id=d.id WHERE d.status='published' AND v.published_at IS NOT NULL AND (d.scope<>'private' OR d.owner_id=$3) AND ($1='' OR strpos(lower(d.title),lower($1))>0) AND ($2='' OR d.category=$2) ORDER BY d.title,v.version DESC",[q,cat,m.id]));
 return <><PageHead title="المستندات" sub="المستندات المنشورة ضمن نطاق عضويتك. تُسجل عمليات التنزيل."/><Panel><form className="filters" method="get" role="search"><label>بحث في العنوان<input name="q" defaultValue={q} type="search"/></label><label>التصنيف<select name="category" defaultValue={cat}><option value="">الكل</option>{L.options(L.docCategory).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label><button>تصفية</button></form>
 <Table caption="المستندات" empty={q||cat?'لا توجد نتائج مطابقة':'لا توجد مستندات منشورة'} head={['المستند','التصنيف','النطاق','النسخة','نُشر','الحجم','']} rows={data.map(d=>({key:d.id,cells:[d.title,L.docCategory[d.category],L.audience[d.scope],d.version,date(d.published_at),<bdi key="k">{d.kb} ك.ب</bdi>,<a key="a" href={'/api/files/'+d.id} download aria-label={'تنزيل '+d.title}>تنزيل</a>]}))}/></Panel></>;
}
