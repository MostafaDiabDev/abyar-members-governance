import {createHash} from 'node:crypto';
import {AppError} from './errors.mjs';
import {authorized} from './actions.mjs';
import {shape,v} from './validate.mjs';
import {createFields} from './modules/members.mjs';
import {entryFields} from './modules/ledger.mjs';
import {one,rows,audit} from './modules/common.mjs';
const yes=x=>/^(نعم|yes|true|1)$/i.test(x)?true:/^(لا|no|false|0|)$/i.test(x)?false:(()=>{throw new Error('نعم أو لا');})();
export const templates={
 members:{memberNo:'رقم العضوية',name:'الاسم',phone:'الجوال',email:'البريد الإلكتروني',joinedOn:'تاريخ الانضمام',isBoard:'عضو مجلس'},
 shares:{memberNo:'رقم العضوية',kind:'النوع',quantity:'عدد الأسهم',amount:'المبلغ',effectiveOn:'تاريخ الحركة',reason:'البيان',reference:'المرجع'}
};
const kinds={'مساهمة':'contribution',contribution:'contribution','تسوية':'adjustment',adjustment:'adjustment'};
const parsers={
 members:shape({...createFields,isBoard:x=>yes(x??''),phone:x=>v.phone(/^5\d{8}$/.test(x)?'0'+x:x)}),
 shares:shape({memberNo:v.text(1,30),kind:x=>kinds[String(x??'').toLowerCase()]??(()=>{throw new Error('مساهمة أو تسوية');})(),...entryFields})
};
export async function previewImport(auth,token,kind,data,filename){
 await authorized(auth,token,{role:'admin',fresh:true},async()=>{});
 if(!Object.hasOwn(templates,kind))throw new AppError('invalid_input',400);
 const {parseTable}=await import('./sheets.mjs'),[head,...body]=parseTable(data),columns=templates[kind],labels=Object.entries(columns);
 const index=Object.fromEntries(labels.map(([k,label])=>[k,head.findIndex(h=>h===label||h.toLowerCase()===k.toLowerCase())]));
 const missing=labels.filter(([k])=>index[k]<0).map(([,l])=>l);if(missing.length)throw new AppError('import_format',400,{fields:{file:'أعمدة ناقصة: '+missing.join('، ')}});
 const lines=body.map((r,n)=>{const raw=Object.fromEntries(labels.map(([k])=>[k,r[index[k]]??'']));try{return {line:n+2,raw,value:parsers[kind](raw),errors:[]};}catch(e){return {line:n+2,raw,errors:Object.entries(e.extra?.fields||{}).map(([k,t])=>columns[k]+': '+t)};}});
 return authorized(auth,token,{role:'admin',fresh:true},async(c,member)=>{
  if(kind==='members'){
   const taken=await rows(c,'SELECT member_no,phone,email FROM members');
   for(const [k,col] of [['memberNo','member_no'],['phone','phone'],['email','email']]){
    const db=new Set(taken.map(x=>x[col])),seen=new Map();
    for(const l of lines)if(l.value){const x=l.value[k];if(db.has(x))l.errors.push(columns[k]+': مسجل لعضو حالي');if(seen.has(x))l.errors.push(`${columns[k]}: مكرر في السطر ${seen.get(x)}`);else seen.set(x,l.line);}
   }
  }else{
   const known=new Map((await rows(c,'SELECT m.id,m.member_no,coalesce(sum(s.quantity_delta),0)::text AS q,(coalesce(sum(s.amount_sar),0)*100)::bigint::text AS a FROM members m LEFT JOIN share_entries s ON s.member_id=m.id WHERE m.member_no IS NOT NULL GROUP BY m.id')).map(m=>[m.member_no,{id:m.id,q:BigInt(m.q),a:BigInt(m.a)}]));
   const cents=t=>{const neg=t.startsWith('-'),[w,f='']=t.replace('-','').split('.');return (neg?-1n:1n)*(BigInt(w)*100n+BigInt(f.padEnd(2,'0')));};
   for(const l of lines)if(l.value){const m=known.get(l.value.memberNo),x=l.value;if(!m){l.errors.push('رقم العضوية غير موجود');continue;}
    const a=cents(x.amount);if(!x.quantity&&!a)l.errors.push('أدخل عدد أسهم أو مبلغاً');if(x.kind==='contribution'&&(x.quantity<0||a<0n))l.errors.push('المساهمة لا تقبل قيمة سالبة');if(x.effectiveOn>new Date(Date.now()+108e5).toISOString().slice(0,10))l.errors.push('تاريخ مستقبلي');
    m.q+=BigInt(x.quantity);m.a+=a;if(m.q<0n||m.a<0n)l.errors.push('يجعل الرصيد سالباً');l.value={...x,memberId:m.id};}
  }
  const errors=lines.filter(l=>l.errors.length).length;
  const imp=await one(c,"INSERT INTO imports(actor_id,status,kind,row_count,error_count,filename,file_sha256,payload) VALUES($1,'preview',$2,$3,$4,$5,$6,$7) RETURNING id",[member.id,kind,lines.length,errors,String(filename||'').slice(0,150),createHash('sha256').update(data).digest('hex'),errors?null:JSON.stringify(lines.map(l=>l.value))]);
  await audit(c,member,'import.previewed','import',imp.id,{kind,rows:lines.length,errors});
  return {id:imp.id,kind,columns:labels.map(([k,label])=>({k,label})),errors,rows:lines.slice(0,200).map(({line,raw,errors})=>({line,raw,errors})),total:lines.length};
 });
}
