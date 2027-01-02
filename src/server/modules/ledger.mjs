import {shape,v} from '../validate.mjs';
import {one,need,audit,notify} from './common.mjs';
export const entryFields={quantity:v.opt(v.int(-1e12,1e12),0),amount:v.opt(v.money,'0'),effectiveOn:v.day,reason:v.text(3,500),reference:v.text(1,200)};
export async function insertEntry(c,actor,e,source,corrects=null){
 const r=await one(c,"INSERT INTO share_entries(member_id,kind,quantity_delta,amount_sar,effective_at,reason,reference,actor_id,corrects_id) VALUES($1,$2,$3,$4,($5||'T00:00:00+03:00')::timestamptz,$6,$7,$8,$9) RETURNING id",[e.memberId,e.kind,e.quantity,e.amount,e.effectiveOn,e.reason,e.reference,actor.id,corrects]);
 await audit(c,actor,'ledger.'+e.kind,'share_entry',r.id,{member:e.memberId,quantity:String(e.quantity),amount:String(e.amount),reference:e.reference,source});return r.id;
}
export const ledger={
 'shares.record':{role:'admin',fresh:true,input:shape({memberId:v.id,kind:v.oneOf(['contribution','adjustment']),...entryFields}),async run(c,{member,input}){
  await need(c,'SELECT id FROM members WHERE id=$1 AND member_no IS NOT NULL',[input.memberId]);const id=await insertEntry(c,member,input,'form');await notify(c,[input.memberId],'سُجلت حركة جديدة في سجل مساهماتك','ledger',id);return {id};
 }},
 // History is never edited: a correction appends the exact opposite entry, linked to the original.
 'shares.correct':{role:'admin',fresh:true,input:shape({id:v.id,reason:v.text(5,500),reference:v.text(1,200)}),async run(c,{member,input}){
  const o=await need(c,"SELECT member_id,(-quantity_delta)::text AS q,(-amount_sar)::text AS a,to_char(now() AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD') AS today FROM share_entries WHERE id=$1",[input.id]);
  const id=await insertEntry(c,member,{memberId:o.member_id,kind:'correction',quantity:o.q,amount:o.a,effectiveOn:o.today,reason:input.reason,reference:input.reference},'form',input.id);
  await notify(c,[o.member_id],'سُجل قيد تصحيحي في سجل مساهماتك','ledger',id);return {id};
 }}
};
