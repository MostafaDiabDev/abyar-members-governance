import {canSeeAudience} from '../domain/policy.mjs';
export async function listPolls(auth,token){
 return auth.withMember(token,async(c,member)=>{
  const r=await c.query(`SELECT p.id,p.title,p.description,p.audience,p.kind,p.opens_at,p.closes_at,
    p.status, v.option_id AS own_option, EXISTS(SELECT 1 FROM eligible_voters e WHERE e.poll_id=p.id AND e.member_id=$1) AS eligible
    FROM polls p LEFT JOIN votes v ON v.poll_id=p.id AND v.member_id=$1
    WHERE p.status IN ('published','closed') AND (p.audience='all' OR $2) ORDER BY p.opens_at DESC`,[member.id,member.isBoard]);return r.rows;
 });
}
export async function castVote(auth,token,pollId,optionId){
 if(![pollId,optionId].every(v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)))return false;
 return auth.withMember(token,async(c,member)=>{
  const p=(await c.query('SELECT * FROM polls WHERE id=$1',[pollId])).rows[0];
  if(!p||!canSeeAudience({status:'active',is_board:member.isBoard},p.audience)||p.status!=='published')return false;
  const r=await c.query(`INSERT INTO votes(poll_id,member_id,option_id)
   SELECT $1,$2,$3 WHERE EXISTS(SELECT 1 FROM eligible_voters WHERE poll_id=$1 AND member_id=$2)
   AND EXISTS(SELECT 1 FROM poll_options WHERE poll_id=$1 AND id=$3)
   AND clock_timestamp() >= $4::timestamptz AND clock_timestamp() < $5::timestamptz
   ON CONFLICT DO NOTHING RETURNING poll_id`,[pollId,member.id,optionId,p.opens_at,p.closes_at]);
  if(r.rows.length!==1)return false;
  await c.query("INSERT INTO audit_events(actor_id,action,entity_type,entity_id) VALUES($1,'vote.cast','poll',$2)",[member.id,pollId]);
  return true;
 });
}
export async function pollDetail(auth,token,id){
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return null;
 return auth.withMember(token,async(c,m)=>{
  const p=(await c.query(`SELECT p.id,p.title,p.description,p.audience,p.kind,p.opens_at,p.closes_at,p.status,
   v.option_id AS own_option, EXISTS(SELECT 1 FROM eligible_voters e WHERE e.poll_id=p.id AND e.member_id=$1) AS eligible,
   (p.opens_at<=clock_timestamp() AND p.closes_at>clock_timestamp() AND p.status='published') AS open_now
   FROM polls p LEFT JOIN votes v ON v.poll_id=p.id AND v.member_id=$1 WHERE p.id=$2 AND p.status IN ('published','closed') AND (p.audience='all' OR $3)`,[m.id,id,m.isBoard])).rows[0];
  if(!p)return null;const options=(await c.query('SELECT id,label,kind FROM poll_options WHERE poll_id=$1 ORDER BY label',[id])).rows;
  return {...p,options};
 });
}
