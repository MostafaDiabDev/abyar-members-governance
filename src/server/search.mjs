// Search only titles through current actor RLS. No external index, no cached personal content, no body/financial search.
import {rows} from './modules/common.mjs';
export async function searchPortal(c,member,q){
 if(typeof q!=='string'||q.trim().length<2)return [];
 q=q.trim().slice(0,100);
 const search=async(sql,params,type,href,download=false)=>(await rows(c,sql,params)).map(x=>({id:x.id,title:x.title,type,href:href(x.id),download}));
 const results=[];
 results.push(...await search("SELECT id,title FROM polls WHERE status IN ('published','closed','cancelled') AND strpos(lower(title),lower($1))>0 ORDER BY created_at DESC LIMIT 12",[q],'تصويت',id=>(member.isAdmin?'/admin/polls/':'/polls/')+id));
 results.push(...await search("SELECT m.id,m.title FROM meetings m JOIN meeting_invites i ON i.meeting_id=m.id AND i.member_id=$2 WHERE m.status IN ('scheduled','held','cancelled') AND strpos(lower(m.title),lower($1))>0 ORDER BY m.starts_at DESC LIMIT 12",[q,member.id],'اجتماع',id=>'/meetings/'+id));
 results.push(...await search("SELECT n.id,n.title FROM news n WHERE n.published_at<=now() AND n.archived_at IS NULL AND strpos(lower(n.title),lower($1))>0 ORDER BY n.published_at DESC LIMIT 12",[q],'خبر',()=>'/news'));
 results.push(...await search(`SELECT DISTINCT ON (d.id) v.id,d.title FROM documents d JOIN document_versions v ON v.document_id=d.id
 WHERE d.status='published' AND v.published_at IS NOT NULL AND v.scan_status='clean' AND (d.scope='all' OR (d.scope='board' AND $3) OR (d.scope='private' AND d.owner_id=$2)) AND strpos(lower(d.title),lower($1))>0
 ORDER BY d.id,v.version DESC LIMIT 12`,[q,member.id,member.isBoard],'مستند',id=>'/api/files/'+id,true));
 results.push(...await search("SELECT id,title FROM resolutions WHERE published_at IS NOT NULL AND status<>'archived' AND strpos(lower(title),lower($1))>0 ORDER BY published_at DESC LIMIT 12",[q],'قرار',()=>'/minutes'));
 if(member.isBoard){
  const prefix=member.isAdmin?'/admin/institution/':'/institution/';
  results.push(...await search("SELECT id,title FROM institutional_spaces WHERE strpos(lower(title),lower($1))>0 ORDER BY updated_at DESC LIMIT 12",[q],'مساحة عمل',id=>prefix+id));
  const items=await rows(c,"SELECT i.id,i.title,i.space_id FROM institutional_items i JOIN institutional_spaces s ON s.id=i.space_id WHERE strpos(lower(i.title),lower($1))>0 ORDER BY i.updated_at DESC LIMIT 12",[q]);
  results.push(...items.map(x=>({id:x.id,title:x.title,type:'بند متابعة',href:prefix+x.space_id,download:false})));
 }
 return results;
}
