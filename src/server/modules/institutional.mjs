import {AppError} from '../errors.mjs';
import {digits,shape,v} from '../validate.mjs';
import {one,rows,need} from './common.mjs';
export const spaceKinds={project:'مشروع',investment:'استثمار',committee:'لجنة',goal:'هدف استراتيجي'};
export const itemKinds={task:'مهمة',milestone:'مرحلة تنفيذ',contract:'عقد',risk:'مخاطر',metric:'مؤشر أداء'};
export const spaceStates={draft:'مسودة',active:'نشط',completed:'مكتمل',archived:'مؤرشف'};
export const itemStates={open:'مفتوح',in_progress:'قيد التنفيذ',done:'مكتمل',archived:'مؤرشف'};
export const severities={low:'منخفض',medium:'متوسط',high:'مرتفع'};
export const scopes={admin:'الإدارة فقط',board:'مجلس الإدارة'};
const ref=v.text(3,300),description=v.opt(v.text(1,3000),'');
const optionalMoney=v.opt(x=>{const t=v.money(x);if(t.startsWith('-'))throw Error('مبلغ غير سالب مطلوب');return t;});
const metric=x=>{const t=digits(x??'').replace(/٫/g,'.').trim();if(!/^-?\d{1,14}(\.\d{1,4})?$/.test(t))throw Error('رقم عشري بدقة تصل إلى أربع منازل');return t;};
const identity={id:v.opt(v.id),revision:v.opt(v.int(1,2147483647))};
const shared={title:v.text(3,200),description,audience:v.oneOf(Object.keys(scopes)),reference:ref};
const spaceInput=shape({...identity,...shared,kind:v.oneOf(Object.keys(spaceKinds)),status:v.oneOf(Object.keys(spaceStates)),startsOn:v.opt(v.day),dueOn:v.opt(v.day),progress:v.int(0,100),ownerId:v.opt(v.id),budget:optionalMoney,cost:optionalMoney,revenue:optionalMoney});
const itemInput=shape({...identity,...shared,spaceId:v.id,kind:v.oneOf(Object.keys(itemKinds)),status:v.oneOf(Object.keys(itemStates)),dueOn:v.opt(v.day),assigneeId:v.opt(v.id),severity:v.opt(v.oneOf(Object.keys(severities))),contractAmount:optionalMoney,metricTarget:v.opt(metric),metricActual:v.opt(metric),metricUnit:v.opt(v.text(1,40)),documentId:v.opt(v.id)});
const stale=()=>new AppError('conflict',409);
function version(i){if((i.id===null)!==(i.revision===null))throw new AppError('invalid_input',400);}
async function saved(c,sql,params){const r=await one(c,sql,params);if(!r)throw stale();return r;}
export async function institutionEnabled(c){return (await one(c,"SELECT setting_enabled('policy.institutional_workspace') AS enabled")).enabled;}
export async function institutionStats(c){
 return one(c,`SELECT (SELECT count(*)::int FROM institutional_spaces WHERE status='active' AND kind IN ('project','investment')) projects,
 (SELECT count(*)::int FROM institutional_spaces WHERE status='active' AND kind='committee') committees,
 (SELECT count(*)::int FROM institutional_spaces WHERE status='active' AND kind='goal') goals,
 (SELECT count(*)::int FROM institutional_items i JOIN institutional_spaces s ON s.id=i.space_id WHERE s.status='active' AND i.kind='task' AND i.status IN ('open','in_progress')) tasks,
 (SELECT count(*)::int FROM institutional_items i JOIN institutional_spaces s ON s.id=i.space_id WHERE s.status='active' AND i.kind='task' AND i.status IN ('open','in_progress') AND i.due_on<(now() AT TIME ZONE 'Asia/Riyadh')::date) overdue,
 (SELECT count(*)::int FROM institutional_items i JOIN institutional_spaces s ON s.id=i.space_id WHERE s.status='active' AND i.kind='risk' AND i.status IN ('open','in_progress') AND i.severity='high') risks,
 (SELECT count(*)::int FROM institutional_items i JOIN institutional_spaces s ON s.id=i.space_id WHERE s.status='active' AND i.kind='contract' AND i.status IN ('open','in_progress') AND i.due_on BETWEEN (now() AT TIME ZONE 'Asia/Riyadh')::date AND (now() AT TIME ZONE 'Asia/Riyadh')::date+30) expiring`);
}
export async function listSpaces(c,kind,page=1,admin=true){
 return rows(c,`SELECT s.id,s.kind,s.title,s.status,s.audience,s.progress,s.due_on::text,m.name AS owner,
 (SELECT count(*)::int FROM institutional_items i WHERE i.space_id=s.id AND i.status IN ('open','in_progress')) AS open_items,count(*) OVER()::int total
 FROM institutional_spaces s LEFT JOIN members m ON m.id=s.owner_id
 WHERE ($1::text IS NULL OR s.kind=$1) AND ($3::boolean OR (s.audience='board' AND s.status IN ('active','completed') AND setting_enabled('policy.institutional_workspace'))) ORDER BY s.updated_at DESC,s.id LIMIT 30 OFFSET $2`,[kind,(page-1)*30,admin]);
}
export async function spaceDetail(c,id,admin){
 const space=await need(c,`SELECT s.*,s.starts_on::text AS start_day,s.due_on::text AS due_day,s.budget_sar::text AS budget,s.cost_sar::text AS cost,s.revenue_sar::text AS revenue,m.name AS owner
 FROM institutional_spaces s LEFT JOIN members m ON m.id=s.owner_id WHERE s.id=$1 AND ($2::boolean OR (s.audience='board' AND s.status IN ('active','completed') AND setting_enabled('policy.institutional_workspace')))`,[id,admin]);
 const items=await rows(c,`SELECT i.*,i.due_on::text AS due_day,i.contract_amount::text AS contract_value,i.metric_target::text AS target,i.metric_actual::text AS actual,m.name AS assignee,d.title AS document_title,
 CASE WHEN d.id IS NOT NULL THEN v.id ELSE NULL END AS download_id
 FROM institutional_items i LEFT JOIN members m ON m.id=i.assignee_id
 LEFT JOIN document_versions v ON v.id=i.document_version_id AND v.scan_status='clean' AND v.published_at IS NOT NULL
 LEFT JOIN documents d ON d.id=v.document_id AND d.status='published' AND d.scope IN ('all','board')
 WHERE i.space_id=$1 AND ($2::boolean OR (i.audience='board' AND i.status<>'archived')) ORDER BY i.status='archived',i.kind,i.due_on NULLS LAST,i.created_at DESC`,[id,admin]);
 const seats=space.kind==='committee'?await rows(c,'SELECT s.*,m.name,m.status AS member_status,m.is_board FROM institutional_seats s JOIN members m ON m.id=s.member_id WHERE s.space_id=$1 AND ($2::boolean OR s.active) ORDER BY s.active DESC,m.name',[id,admin]):[];
 const history=admin?await rows(c,`SELECT h.id::text,h.entity_type,h.entity_id,h.action,h.created_at,m.name,h.after_record->>'title' AS title,h.after_record->>'responsibility' AS responsibility,h.after_record->>'revision' AS revision FROM institutional_history h LEFT JOIN members m ON m.id=h.actor_id WHERE h.space_id=$1 ORDER BY h.id DESC LIMIT 30`,[id]):[];
 return {space,items,seats,history,
  people:admin?await rows(c,"SELECT id,name,member_no FROM members WHERE status='active' AND is_board ORDER BY member_no"):[],
  docs:admin?await rows(c,"SELECT v.id,d.title,v.version FROM documents d JOIN document_versions v ON d.id=v.document_id WHERE d.scope IN ('all','board') AND d.status='published' AND v.scan_status='clean' AND v.published_at IS NOT NULL ORDER BY d.title,v.version DESC"):[]};
}
export const institutional={
 'institution.space_save':{role:'admin',fresh:true,input:spaceInput,async run(c,{member,input:i}){
  version(i);if(i.startsOn&&i.dueOn&&i.startsOn>i.dueOn)throw new AppError('invalid_input',400,{fields:{dueOn:'تاريخ النهاية قبل البداية'}});
  const fields=[i.title,i.description,i.audience,i.status,i.startsOn,i.dueOn,i.progress,i.ownerId,i.budget,i.cost,i.revenue,i.reference];
  if(i.id)return saved(c,`UPDATE institutional_spaces SET title=$1,description=$2,audience=$3,status=$4,starts_on=$5,due_on=$6,progress=$7,owner_id=$8,budget_sar=$9,cost_sar=$10,revenue_sar=$11,reference=$12 WHERE id=$13 AND kind=$14 AND revision=$15 RETURNING id,revision`,[...fields,i.id,i.kind,i.revision]);
  return one(c,`INSERT INTO institutional_spaces(title,description,audience,status,starts_on,due_on,progress,owner_id,budget_sar,cost_sar,revenue_sar,reference,kind,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id,revision`,[...fields,i.kind,member.id]);
 }},
 'institution.item_save':{role:'admin',fresh:true,input:itemInput,async run(c,{member,input:i}){
  version(i);
  const space=await need(c,'SELECT id,status FROM institutional_spaces WHERE id=$1',[i.spaceId]);if(space.status==='archived')throw new AppError('institutional_archived');
  const fields=[i.title,i.description,i.audience,i.status,i.dueOn,i.assigneeId,i.severity,i.contractAmount,i.metricTarget,i.metricActual,i.metricUnit,i.documentId,i.reference];
  if(i.id)return saved(c,`UPDATE institutional_items SET title=$1,description=$2,audience=$3,status=$4,due_on=$5,assignee_id=$6,severity=$7,contract_amount=$8,metric_target=$9,metric_actual=$10,metric_unit=$11,document_version_id=$12,reference=$13 WHERE id=$14 AND space_id=$15 AND kind=$16 AND revision=$17 RETURNING id,revision`,[...fields,i.id,i.spaceId,i.kind,i.revision]);
  return one(c,`INSERT INTO institutional_items(title,description,audience,status,due_on,assignee_id,severity,contract_amount,metric_target,metric_actual,metric_unit,document_version_id,reference,space_id,kind,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id,revision`,[...fields,i.spaceId,i.kind,member.id]);
 }},
 'institution.seat_save':{role:'admin',fresh:true,input:shape({...identity,spaceId:v.id,memberId:v.id,responsibility:v.text(2,100),active:v.bool}),async run(c,{member,input:i}){
  version(i);if(i.id)return saved(c,'UPDATE institutional_seats SET responsibility=$1,active=$2 WHERE id=$3 AND space_id=$4 AND member_id=$5 AND revision=$6 RETURNING id,revision',[i.responsibility,i.active,i.id,i.spaceId,i.memberId,i.revision]);
  return one(c,'INSERT INTO institutional_seats(space_id,member_id,responsibility,active,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,revision',[i.spaceId,i.memberId,i.responsibility,true,member.id]);
 }},
 'institution.task_progress':{role:'board',input:shape({id:v.id,revision:v.int(1,2147483647),status:v.oneOf(['in_progress','done'])}),async run(c,{input:i}){
  await c.query('SELECT progress_institutional_task($1,$2,$3)',[i.id,i.revision,i.status]);
 }}
};
