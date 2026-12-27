import {ActionForm} from './forms.jsx';
import {options,pollKind} from '../domain/labels.mjs';
import {localInput} from './kit.jsx';
export async function pollFormData(c,rows){return {
 rules:(await rows(c,'SELECT id,label,quorum_numerator AS n,quorum_denominator AS d FROM voting_rules ORDER BY created_by,approved_at DESC')).map(r=>({value:r.id,label:`${r.label} (النصاب ${r.n}/${r.d})`})),
 docs:(await rows(c,"SELECT v.id,d.title,d.scope,v.version FROM document_versions v JOIN documents d ON d.id=v.document_id WHERE v.published_at IS NOT NULL AND d.status='published' AND d.scope<>'private' AND d.category<>'minutes' ORDER BY d.title")).map(d=>({value:d.id,label:`${d.title} · نسخة ${d.version}${d.scope==='board'?' · للمجلس فقط':''}`})),
 minutes:(await rows(c,"SELECT mv.id,mv.version,d.title,d.scope FROM minute_versions mv JOIN document_versions v ON v.id=mv.document_version_id JOIN documents d ON d.id=v.document_id WHERE v.scan_status='clean' AND NOT EXISTS(SELECT 1 FROM polls p WHERE p.minute_version_id=mv.id AND p.status IN ('published','closed')) ORDER BY mv.created_at DESC")).map(m=>({value:m.id,label:`${m.title} · نسخة ${m.version} · ${m.scope==='board'?'مجلس الإدارة':'جميع الأعضاء'}`}))};}
export function PollForm({poll:p,data}){
 return <ActionForm action="polls.save" hidden={p?{id:p.id,kind:p.kind,minuteVersionId:p.minute_version_id}:{}} submit={p?'حفظ المسودة':'إنشاء مسودة'} success="حُفظت المسودة" next={p?undefined:'/admin/polls/{id}'} reset={false} fields={[
  ...(p?[]:[{name:'kind',label:'النوع',type:'select',options:options(pollKind),value:'survey'}]),
  {name:'title',label:'الموضوع',max:200,value:p?.title},{name:'description',label:'الشرح',type:'textarea',required:false,max:5000,value:p?.description},
  {name:'audience',label:'الفئة المؤهلة',type:'select',options:[{value:'all',label:'جميع الأعضاء'},{value:'board',label:'مجلس الإدارة فقط'}],value:p?.audience},
  {name:'opensAt',label:'يفتح (بتوقيت الرياض)',type:'datetime-local',value:p&&localInput(p.opens_at)},{name:'closesAt',label:'يغلق (بتوقيت الرياض)',type:'datetime-local',value:p&&localInput(p.closes_at)},
  ...(!p||p.kind==='survey'?[{name:'options',label:'الخيارات',type:'textarea',hint:'كل خيار في سطر، خياران على الأقل',value:p?.options.map(o=>o.label).join('\n'),...(p?{}:{showIf:{kind:'survey'}})}]:[]),
  ...(!p||p.kind!=='survey'?[{name:'ruleId',label:'قاعدة التصويت المعتمدة',type:'select',options:data.rules,placeholder:data.rules.length?'اختر':'سجّل قاعدة معتمدة أولاً',value:p?.rule_id,...(p?{}:{showIf:{kind:['decision','minutes_approval']}})},{name:'allowAbstain',label:'إتاحة خيار «ممتنع»',type:'checkbox',value:p?.options.some(o=>o.kind==='abstain')||false,...(p?{}:{showIf:{kind:['decision','minutes_approval']}})}]:[]),
  ...(!p?[{name:'minuteVersionId',label:'نسخة المحضر',type:'select',options:data.minutes,placeholder:data.minutes.length?'اختر':'لا توجد نسخ جاهزة للاعتماد',showIf:{kind:'minutes_approval'}}]:[]),
  {name:'documentIds',label:'المستندات الداعمة',type:'checks',options:data.docs,none:'لا توجد مستندات منشورة لإرفاقها.',value:p?.documents||[]}
 ]}/>;
}
