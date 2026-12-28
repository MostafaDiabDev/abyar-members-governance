import Link from 'next/link';
import {load} from '../server/portal.mjs';
import {rows} from '../server/modules/common.mjs';
import {spaceKinds,itemKinds,spaceStates,itemStates,severities,scopes,institutionStats,institutionEnabled,listSpaces,spaceDetail} from '../server/modules/institutional.mjs';
import {UUID} from '../server/validate.mjs';
import {AppError} from '../server/errors.mjs';
import {PageHead,Panel,Table,Stats,Notice,Empty,Badge,Facts,Pager,Ltr,num,money,dateTime} from './kit.jsx';
import {DialogForm,ExportButton,ActionButton} from './forms.jsx';
const opts=x=>Object.entries(x).map(([value,label])=>({value,label}));
const baseFields=p=>[{name:'title',label:'العنوان',value:p?.title||'',max:200},{name:'description',label:'الوصف',type:'textarea',required:false,value:p?.description||'',max:3000},{name:'audience',label:'نطاق الاطلاع',type:'select',options:opts(scopes),value:p?.audience||'admin'}];
const source=p=>({name:'reference',label:'مرجع المصدر أو الاعتماد',value:p?.reference||'',max:300,hint:'مرجع داخلي معتمد؛ لا تدخل كلمات مرور أو بيانات شخصية.'});
const person=(name,label,people,value)=>({name,label,type:'select',required:false,options:people.map(m=>({value:m.id,label:m.name+' ('+m.member_no+')'})),value:value||''});
const numberField=(name,label,value,conditional)=>({name,label,required:false,value:value??'',dir:'ltr',...conditional});
const kindConditional=(existing,kinds)=>existing?{}:{showIf:{kind:kinds}};
const visible=(existing,kinds)=>!existing||kinds.includes(existing.kind);
function spaceFields(people,p){
 const finance=['project','investment'],condition=kindConditional(p,finance);
 return [...(!p?[{name:'kind',label:'نوع المساحة',type:'select',options:opts(spaceKinds)}]:[]),...baseFields(p),
  {name:'status',label:'الحالة',type:'select',options:opts(spaceStates),value:p?.status||'draft'},person('ownerId','مسؤول المتابعة',people,p?.owner_id),
  {name:'startsOn',label:'تاريخ البداية',type:'date',required:false,value:p?.start_day||''},{name:'dueOn',label:'الموعد المستهدف',type:'date',required:false,value:p?.due_day||''},
  {name:'progress',label:'نسبة الإنجاز من 0 إلى 100',dir:'ltr',value:String(p?.progress??0)},
  ...(visible(p,finance)?[numberField('budget','الميزانية المعتمدة (ر.س)',p?.budget,condition),numberField('cost','التكلفة المسجلة (ر.س)',p?.cost,condition),numberField('revenue','الإيراد المسجل (ر.س)',p?.revenue,condition)]:[]),source(p)];
}
function itemFields(people,docs,p){
 const metric=['metric'],risk=['risk'],contract=['contract'];
 return [...(!p?[{name:'kind',label:'نوع البند',type:'select',options:opts(itemKinds)}]:[]),...baseFields(p),{name:'status',label:'الحالة',type:'select',options:opts(itemStates),value:p?.status||'open'},
 {name:'dueOn',label:'الموعد المستهدف أو انتهاء العقد',type:'date',required:false,value:p?.due_day||''},person('assigneeId','مسؤول المتابعة',people,p?.assignee_id),
 ...(visible(p,risk)?[{name:'severity',label:'مستوى المخاطر المدخل',type:'select',options:opts(severities),value:p?.severity||'',...kindConditional(p,risk)}]:[]),
 ...(visible(p,contract)?[numberField('contractAmount','القيمة المسجلة للعقد (ر.س)',p?.contract_value,kindConditional(p,contract))]:[]),
 ...(visible(p,metric)?[{...numberField('metricTarget','القيمة المستهدفة',p?.target,kindConditional(p,metric)),required:true},numberField('metricActual','القيمة الفعلية المسجلة',p?.actual,kindConditional(p,metric)),{name:'metricUnit',label:'وحدة القياس',max:40,value:p?.metric_unit||'',...kindConditional(p,metric)}]:[]),
 {name:'documentId',label:'مستند منشور (اختياري)',type:'select',required:false,options:docs.map(d=>({value:d.id,label:d.title+' · '+d.version})),value:p?.document_version_id||''},source(p)];
}
const stateTone=s=>['completed','done'].includes(s)?'good':['active','in_progress'].includes(s)?'info':s==='archived'?'neutral':'warn';
const day=x=>x?<Ltr>{x}</Ltr>:'—';
const kindName={...spaceKinds,...itemKinds};
const stateName={...spaceStates,...itemStates};
const short=s=><span className="note">{s}</span>;
export async function InstitutionalList({searchParams,admin=false}){
 const q=await searchParams,kind=Object.hasOwn(spaceKinds,q.kind||'')?q.kind:null,page=Math.max(1,Math.min(10000,parseInt(q.page,10)||1)),base=admin?'/admin/institution':'/institution';
 const {data:d}=await load(admin?'admin':'board',async c=>({on:await institutionEnabled(c),items:await listSpaces(c,kind,page,admin),stats:admin?await institutionStats(c):null,
 people:admin?await rows(c,"SELECT id,name,member_no FROM members WHERE status='active' AND is_board ORDER BY member_no"):[]}));
 return <><PageHead title={admin?'الإدارة المؤسسية':'مساحات عمل المجلس'} sub={admin?'المشاريع والاستثمارات واللجان والأهداف؛ سجلات متابعة داخلية وليست معاملات مالية أو قرارات رسمية.':'المساحات والبنود المعتمدة للمشاركة مع المجلس.'}>
 {admin&&<><ExportButton kind="institution-spaces" label="تصدير المساحات CSV"/><DialogForm label="إضافة مساحة عمل" action="institution.space_save" fields={spaceFields(d.people)} next="/admin/institution/{id}"/></>}</PageHead>
 {!d.on&&<Notice>{admin?<><span>المشاركة مع المجلس متوقفة. يمكن تجهيز سجلات الإدارة قبل الاعتماد. </span><Link href="/admin/settings">الإعدادات والسياسات</Link></>:'لم تُعتمد مشاركة مساحات العمل بعد.'}</Notice>}
 {admin&&<Stats items={[{label:'مشاريع واستثمارات نشطة',value:d.stats.projects},{label:'لجان نشطة',value:d.stats.committees},{label:'أهداف نشطة',value:d.stats.goals},{label:'مهام مفتوحة',value:d.stats.tasks},{label:'مهام متأخرة',value:d.stats.overdue},{label:'مخاطر مرتفعة مفتوحة',value:d.stats.risks}]}/>}
 <Panel title="مساحات العمل"><form className="filters" method="get"><label>النوع<select name="kind" defaultValue={kind||''}><option value="">كل الأنواع</option>{opts(spaceKinds).map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label><button>تصفية</button></form>
 {d.items.length?<div className="workspace-grid">{d.items.map(p=><article className="workspace-card" key={p.id}><div className="row"><Badge tone={stateTone(p.status)}>{spaceStates[p.status]}</Badge><span className="note">{spaceKinds[p.kind]}{admin?' · '+scopes[p.audience]:''}</span></div><h3><Link href={base+'/'+p.id}>{p.title}</Link></h3><div className="progress-caption"><span>الإنجاز المسجل</span><Ltr>{p.progress}%</Ltr></div><progress aria-label={'إنجاز '+p.title} value={p.progress} max={100}/><p className="note">{p.owner||'لم يحدد المسؤول'} · {p.open_items} بند مفتوح</p><p className="note">الموعد: {day(p.due_on)}</p></article>)}</div>:<Empty title="لا توجد مساحات متاحة"/>}
 <Pager page={page} total={d.items[0]?.total||0} size={30} href={n=>base+'?'+new URLSearchParams({...(kind?{kind}:{}),page:n})}/></Panel></>;
}
export async function InstitutionalDetail({params,admin=false}){
 const {id}=await params,base=admin?'/admin/institution':'/institution';
 const {member,data:d}=await load(admin?'admin':'board',async c=>{if(!UUID.test(id))throw new AppError('not_found',404);return spaceDetail(c,id,admin);});
 const p=d.space,archived=p.status==='archived',total=d.items.filter(i=>i.status!=='archived').length,done=d.items.filter(i=>i.status==='done').length;
 return <><PageHead title={p.title} sub={spaceKinds[p.kind]+' · '+scopes[p.audience]} back={[base,'مساحات العمل']}><Badge tone={stateTone(p.status)}>{spaceStates[p.status]}</Badge>
 {admin&&<><ExportButton kind="institution-items" id={id} label="تصدير البنود"/><ExportButton kind="institution-history" id={id} label="تصدير سجل التعديلات"/><DialogForm label="تعديل المساحة" action="institution.space_save" hidden={{id,revision:p.revision,kind:p.kind}} fields={spaceFields(d.people,p)}/></>}</PageHead>
 {archived&&<Notice>المساحة مؤرشفة. استعد حالتها من تعديل المساحة قبل تحديث البنود.</Notice>}
 <div className="columns"><div className="stack"><Panel title="نظرة عامة"><p className="prose">{p.description||'لم يضاف وصف.'}</p><Facts items={[['المسؤول',p.owner],['البداية',day(p.start_day)],['الموعد المستهدف',day(p.due_day)],['المرجع',p.reference],['الإنجاز المسجل',<Ltr key="p">{p.progress}%</Ltr>]]}/><progress value={p.progress} max={100} aria-label="نسبة الإنجاز المسجلة"/></Panel>
 {['project','investment'].includes(p.kind)&&<Panel title="الأرقام المعتمدة المسجلة"><p className="note">قيم مدخلة من مصدر معتمد. لا تُحسب عوائد أو توصيات استثمارية.</p><Facts items={[['الميزانية',p.budget===null?'—':money(p.budget)],['التكلفة',p.cost===null?'—':money(p.cost)],['الإيراد',p.revenue===null?'—':money(p.revenue)]]}/></Panel>}</div>
 <div className="stack"><Panel title="متابعة البنود"><Stats items={[{label:'البنود',value:total},{label:'المكتملة',value:done}]}/><p className="note">نسبة إنجاز المساحة يسجلها المسؤول؛ عدد البنود لا يحدد نتائج تصويت أو اعتماد قرار.</p></Panel>
 {p.kind==='committee'&&<Panel title="تكوين اللجنة" action={admin&&!archived&&<DialogForm label="إضافة عضو مجلس" action="institution.seat_save" hidden={{spaceId:id,active:true}} fields={[{...person('memberId','عضو المجلس',d.people,''),required:true},{name:'responsibility',label:'دور المتابعة',max:100}]}/>}><p className="note">التكوين الإداري للمتابعة، لا يغير صلاحيات المجلس أو التصويت.</p><Table caption="عضوية اللجنة" head={['العضو','المسؤولية','الحالة','']} rows={d.seats.map(s=>({key:s.id,cells:[s.name,s.responsibility,<Badge key="s" tone={s.active&&s.member_status==='active'&&s.is_board?'good':'neutral'}>{s.active&&s.member_status==='active'&&s.is_board?'نشط':'غير نشط'}</Badge>,admin&&!archived&&<DialogForm key="e" label="تعديل" tone="secondary small" action="institution.seat_save" hidden={{id:s.id,revision:s.revision,spaceId:id,memberId:s.member_id}} fields={[{name:'responsibility',label:'دور المتابعة',value:s.responsibility,max:100},{name:'active',label:'عضوية المتابعة نشطة',type:'checkbox',value:s.active}]}/>]}))}/></Panel>}</div></div>
 <Panel title="المهام والعقود والمخاطر والمؤشرات" action={admin&&!archived&&<DialogForm label="إضافة بند" action="institution.item_save" hidden={{spaceId:id}} fields={itemFields(d.people,d.docs)}/>}>
 {d.items.length?opts(itemKinds).filter(k=>d.items.some(i=>i.kind===k.value)).map(k=><section key={k.value} className="work-section"><h3>{k.label}</h3>
 <Table caption={k.label} head={['البند','الحالة','الموعد','المسؤول','التفاصيل','المرجع','']} rows={d.items.filter(i=>i.kind===k.value).map(i=>({key:i.id,cells:[
 <div key="t"><strong>{i.title}</strong>{i.description&&<p className="note prose">{i.description}</p>}{admin&&short(scopes[i.audience])}</div>,<Badge key="st" tone={stateTone(i.status)}>{itemStates[i.status]}</Badge>,day(i.due_day),i.assignee||'—',
 <div key="i">{i.kind==='risk'&&<Badge tone={i.severity==='high'?'bad':i.severity==='medium'?'warn':'neutral'}>{severities[i.severity]}</Badge>}{i.kind==='contract'&&i.contract_value!==null&&money(i.contract_value)}{i.kind==='metric'&&<><p>المستهدف: <Ltr>{num(i.target)}</Ltr> {i.metric_unit}</p><p>الفعلي: <Ltr>{num(i.actual)}</Ltr> {i.metric_unit}</p></>}{i.download_id&&<p><a href={'/api/files/'+i.download_id} download>{i.document_title}</a></p>}</div>,i.reference,
 admin&&!archived?<DialogForm key="e" label="تعديل" tone="secondary small" action="institution.item_save" hidden={{id:i.id,revision:i.revision,spaceId:id,kind:i.kind}} fields={itemFields(d.people,d.docs,i)}/>:(!admin&&p.status==='active'&&i.kind==='task'&&i.assignee_id===member.id&&['open','in_progress'].includes(i.status)?<div className="row" key="a">{i.status==='open'&&<ActionButton action="institution.task_progress" body={{id:i.id,revision:i.revision,status:'in_progress'}} label="بدء"/>}<ActionButton action="institution.task_progress" body={{id:i.id,revision:i.revision,status:'done'}} label="إنجاز"/></div>:null)]}))}/></section>):<Empty title="لم تُضف بنود"/>}</Panel>
 {admin&&<Panel title="آخر التغييرات المسجلة"><Table caption="تاريخ التغييرات" head={['الوقت','بواسطة','السجل','الإصدار']} rows={d.history.map(h=>({key:h.id,cells:[dateTime(h.created_at),h.name||'المالك',h.title||h.responsibility||h.entity_type,h.revision]}))}/></Panel>}</>;
}
