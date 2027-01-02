import {AppError} from '../errors.mjs';
import {digits,shape,v} from '../validate.mjs';
import {one,need,rows,audit} from './common.mjs';
export const disclosureKinds=['nominal','valuation','ownership','dividend'];
export const disclosureLabels={nominal:'القيمة الاسمية للسهم',valuation:'التقييم المعتمد للسهم',ownership:'نسبة الملكية المعتمدة',dividend:'توزيعات معتمدة'};
const amount=x=>{
 const t=digits(x??'').replace(/٫/g,'.').trim();
 if(!/^\d{1,14}(\.\d{1,4})?$/.test(t))throw Error('أدخل قيمة عشرية غير سالبة بدقة تصل إلى أربع منازل');
 return t;
};
function amountFor(kind,value){
 if((kind==='dividend'&&(value.split('.')[1]?.length||0)>2)||(kind==='ownership'&&Number(value)>100))
  throw new AppError('invalid_input',400,{fields:{amount:'التوزيعات بمنزلتين عشريتين، والنسبة بين 0 و100'}});
 return value;
}
export async function disclosureEnabled(c){return (await one(c,"SELECT setting_enabled('policy.portfolio_disclosure') AS enabled")).enabled;}
export async function currentDisclosures(c,memberId){
 return rows(c,`SELECT p.id,p.kind,p.effective_on::text,p.period_year,p.amount::text,p.reference FROM portfolio_disclosures p
 WHERE p.member_id=$1 AND NOT p.withdrawn AND NOT EXISTS(SELECT 1 FROM portfolio_disclosures n WHERE n.supersedes_id=p.id)
 AND setting_enabled('policy.portfolio_disclosure') ORDER BY p.effective_on DESC,p.kind,p.period_year DESC`,[memberId]);
}
const ref=v.text(3,300);
async function insert(c,member,p){
 if(!await disclosureEnabled(c))throw new AppError('policy_disabled',403);
 const {id}=await one(c,`INSERT INTO portfolio_disclosures(member_id,kind,effective_on,period_year,amount,withdrawn,reference,actor_id,supersedes_id)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,[p.memberId,p.kind,p.effectiveOn,p.periodYear,p.amount,p.withdrawn,p.reference,member.id,p.supersedesId]);
 await audit(c,member,p.withdrawn?'disclosure.withdrawn':p.supersedesId?'disclosure.revised':'disclosure.recorded','portfolio_disclosure',id,{member:p.memberId,kind:p.kind,reference:p.reference,supersedes:p.supersedesId});
 return {id};
}
export const disclosures={
 'disclosures.record':{role:'admin',fresh:true,input:shape({memberId:v.id,kind:v.oneOf(disclosureKinds),effectiveOn:v.day,periodYear:v.opt(v.int(1900,9999)),amount,reference:ref}),async run(c,{member,input:i}){
  if((i.kind==='dividend')!==(i.periodYear!==null))throw new AppError('invalid_input',400,{fields:{periodYear:'سنة التوزيع مطلوبة للتوزيعات فقط'}});
  await need(c,'SELECT id FROM members WHERE id=$1 AND member_no IS NOT NULL',[i.memberId]);
  return insert(c,member,{...i,amount:amountFor(i.kind,i.amount),withdrawn:false,supersedesId:null});
 }},
 'disclosures.revise':{role:'admin',fresh:true,input:shape({id:v.id,withdrawn:v.bool,amount:v.opt(amount),reference:ref}),async run(c,{member,input:i}){
  const p=await need(c,'SELECT *,effective_on::text AS effective_day FROM portfolio_disclosures WHERE id=$1',[i.id]);
  if(i.withdrawn?i.amount!==null:i.amount===null)throw new AppError('invalid_input',400,{fields:{amount:'أدخل قيمة التصحيح فقط، أو اختر السحب دون قيمة'}});
  return insert(c,member,{memberId:p.member_id,kind:p.kind,effectiveOn:p.effective_day,periodYear:p.period_year,amount:i.withdrawn?null:amountFor(p.kind,i.amount),withdrawn:i.withdrawn,reference:i.reference,supersedesId:i.id});
 }}
};
