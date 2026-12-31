import {canSeeAudience} from '../domain/policy.mjs';
export async function listPolls(auth,token){
 return auth.withMember(token,async(c,member)=>{
  if(member.isTechnical)return null;
  await c.query('SELECT close_due_polls()');
  const r=await c.query(`SELECT p.id,p.title,p.description,p.audience,p.kind,p.opens_at,p.closes_at,(p.opens_at<=now() AND p.closes_at>now() AND p.status='published') AS open_now,
    p.status, v.option_id AS own_option, EXISTS(SELECT 1 FROM eligible_voters e WHERE e.poll_id=p.id AND e.member_id=$1) AS eligible
    FROM polls p LEFT JOIN votes v ON v.poll_id=p.id AND v.member_id=$1
    WHERE (p.status IN ('published','closed') OR (p.status='cancelled' AND p.published_at IS NOT NULL)) AND (p.audience='all' OR $2) ORDER BY p.opens_at DESC`,[member.id,member.isBoard]);return r.rows;
 });
}
export async function castVote(auth,token,pollId,optionId){
 if(![pollId,optionId].every(v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)))return false;
 return auth.withMember(token,async(c,member)=>{
  if(member.isTechnical)return null;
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
  if(m.isTechnical)return null;
  await c.query('SELECT close_due_polls()');
  const p=(await c.query(`SELECT p.id,p.title,p.description,p.audience,p.kind,p.opens_at,p.closes_at,p.status,p.cancellation_reason,p.rule_id,p.minute_version_id,
   v.option_id AS own_option, EXISTS(SELECT 1 FROM eligible_voters e WHERE e.poll_id=p.id AND e.member_id=$1) AS eligible,
   (p.opens_at<=clock_timestamp() AND p.closes_at>clock_timestamp() AND p.status='published') AS open_now
   FROM polls p LEFT JOIN votes v ON v.poll_id=p.id AND v.member_id=$1 WHERE p.id=$2 AND (p.status IN ('published','closed') OR (p.status='cancelled' AND p.published_at IS NOT NULL)) AND (p.audience='all' OR $3)`,[m.id,id,m.isBoard])).rows[0];
  if(!p)return null;const options=(await c.query("SELECT id,label,kind FROM poll_options WHERE poll_id=$1 ORDER BY CASE kind WHEN 'yes' THEN 1 WHEN 'no' THEN 2 WHEN 'abstain' THEN 3 ELSE 4 END,label",[id])).rows;
  const documents=(await c.query('SELECT v.id,d.title,v.filename,v.version FROM poll_documents pd JOIN document_versions v ON v.id=pd.document_version_id JOIN documents d ON d.id=v.document_id WHERE pd.poll_id=$1 ORDER BY d.title',[id])).rows;
  if(p.minute_version_id)documents.unshift(...(await c.query('SELECT v.id,d.title,v.filename,v.version FROM minute_versions mv JOIN document_versions v ON v.id=mv.document_version_id JOIN documents d ON d.id=v.document_id WHERE mv.id=$1',[p.minute_version_id])).rows);
  const rule=(await c.query('SELECT label,quorum_numerator,quorum_denominator,abstention_counts_for_quorum FROM voting_rules WHERE id=$1',[p.rule_id])).rows[0]??null;
  // Null for members unless the disclosure policy is approved (RLS).
  const result=(await c.query('SELECT r.snapshot,r.closed_at,c.certified_at FROM results r LEFT JOIN result_certifications c ON c.poll_id=r.poll_id WHERE r.poll_id=$1',[id])).rows[0]??null;
  return {...p,options,documents,rule,result};
 });
}
