import {AppError} from '../errors.mjs';
export const one=async(c,sql,params=[])=>(await c.query(sql,params)).rows[0];
export const rows=async(c,sql,params=[])=>(await c.query(sql,params)).rows;
export const need=async(c,sql,params)=>{const r=await one(c,sql,params);if(!r)throw new AppError('not_found',404);return r;};
export const audit=(c,member,action,type,id,details={})=>c.query('INSERT INTO audit_events(actor_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5)',[member.id,action,type,id===null?null:String(id),JSON.stringify(details)]);
export const notify=(c,ids,title,type,id)=>c.query("INSERT INTO notifications(member_id,title,source_type,source_id) SELECT id,left($2,300),$3,$4 FROM members WHERE id=ANY($1::uuid[]) AND status='active'",[ids,title,type,id]);
export const audienceIds=async(c,audience)=>(await rows(c,"SELECT id FROM members WHERE status='active' AND ($1='all' OR is_board)",[audience])).map(x=>x.id);
export const adminIds=async c=>(await rows(c,"SELECT id FROM members WHERE is_admin AND status='active'")).map(x=>x.id);
// Single-row write that must have matched something the caller may touch.
export const change=async(c,sql,params)=>{const r=await c.query(sql,params);if(!(r.rowCount??r.affectedRows??r.rows.length))throw new AppError('not_found',404);return r.rows[0];};
