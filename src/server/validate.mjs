import {AppError} from './errors.mjs';
import {normalizePhone} from './auth.mjs';
const bad=text=>{throw new Error(text);};
export const digits=v=>String(v).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776));
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const blank=v=>v===undefined||v===null||v==='';
export const v={
 text:(min,max)=>x=>{if(typeof x!=='string')bad('مطلوب');const t=x.replace(/\r\n/g,'\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim();if(t.length<min)bad(min>1?`${min} أحرف على الأقل`:'مطلوب');if(t.length>max)bad(`الحد الأقصى ${max} حرفاً`);return t;},
 id:x=>typeof x==='string'&&UUID.test(x)?x.toLowerCase():bad('اختيار غير صالح'),
 ids:max=>x=>{const a=blank(x)?[]:Array.isArray(x)?x:[x];if(a.length>max)bad('عدد كبير');return [...new Set(a.map(v.id))];},
 oneOf:list=>x=>list.includes(x)?x:bad('اختيار غير صالح'),
 bool:x=>x===true||x==='true'?true:x===false||x==='false'||blank(x)?false:bad('قيمة غير صالحة'),
 int:(min,max)=>x=>{const t=digits(x??'').trim();if(!/^-?\d{1,15}$/.test(t))bad('أدخل عدداً صحيحاً');const n=Number(t);return n<min||n>max?bad(`القيمة بين ${min} و${max}`):n;},
 // Money stays a decimal string end to end; it is never converted to a JavaScript number.
 money:x=>{const t=digits(x??'').replace(/٫/g,'.').replace(/[,٬\s]/g,'');return /^-?\d{1,15}(\.\d{1,2})?$/.test(t)?t:bad('مبلغ بالريال بمنزلتين عشريتين كحد أقصى');},
 day:x=>{const t=digits(x??'').trim();const d=new Date(t+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(t)&&!isNaN(d)&&d.toISOString().startsWith(t)?t:bad('تاريخ بصيغة YYYY-MM-DD');},
 // datetime-local values are Riyadh wall-clock time (UTC+3, no daylight saving).
 time:x=>{const t=String(x??'');if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t))bad('حدد التاريخ والوقت');const d=new Date(t+':00+03:00');return isNaN(d)?bad('حدد التاريخ والوقت'):d.toISOString();},
 phone:x=>normalizePhone(typeof x==='number'?String(x):x)??bad('رقم جوال غير صالح'),
 email:x=>{const t=String(x??'').trim().toLowerCase();return t.length<=254&&/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(t)?t:bad('بريد إلكتروني غير صالح');},
 url:x=>{let u;try{u=new URL(x);}catch{bad('رابط غير صالح');}return u.protocol==='https:'&&!u.username&&u.href.length<1000?u.href:bad('رابط يبدأ بـ https');},
 opt:(rule,empty=null)=>x=>blank(x)?empty:rule(x),
 list:(rule,min,max)=>x=>{if(!Array.isArray(x)||x.length<min||x.length>max)bad(`العدد بين ${min} و${max}`);return x.map(rule);}
};
export const shape=fields=>input=>{
 const src=input&&typeof input==='object'&&!Array.isArray(input)?input:{},out={},errors={};
 for(const [k,rule] of Object.entries(fields)){try{out[k]=rule(Object.hasOwn(src,k)?src[k]:undefined);}catch(e){errors[k]=e.message;}}
 if(Object.keys(errors).length)throw new AppError('invalid_input',400,{fields:errors});
 return out;
};
