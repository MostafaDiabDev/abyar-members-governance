import {load} from '../../../../src/server/portal.mjs';
import {rows,need} from '../../../../src/server/modules/common.mjs';
import {UUID} from '../../../../src/server/validate.mjs';
import {AppError} from '../../../../src/server/errors.mjs';
import {PageHead,Panel,Badge,dateTime} from '../../../../src/ui/kit.jsx';
import {ActionForm,ActionButton} from '../../../../src/ui/forms.jsx';
import * as L from '../../../../src/domain/labels.mjs';
export default async function Page({params}){
 const {id}=await params,{member,data:{r,list}}=await load('member',async c=>{if(!UUID.test(id))throw new AppError('not_found',404);return {r:await need(c,'SELECT r.*,m.name FROM support_requests r JOIN members m ON m.id=r.member_id WHERE r.id=$1',[id]),list:await rows(c,'SELECT s.id,s.body,s.created_at,s.author_id,m.name FROM support_messages s JOIN members m ON m.id=s.author_id WHERE s.request_id=$1 ORDER BY s.id',[id])};}),own=r.member_id===member.id;
 return <><PageHead title={r.subject} sub={`${L.supportKind[r.kind]??r.kind} · ${r.name}`} back={own?['/support','الدعم']:['/admin/support','طلبات الدعم']}><Badge of={L.supportStatus[r.status]}/>{member.isAdmin&&r.status!=='resolved'&&<>{r.status==='pending'&&<ActionButton action="support.set_status" body={{id,status:'in_progress'}} label="بدء المعالجة"/>}<ActionButton action="support.set_status" body={{id,status:'resolved'}} label="إغلاق الطلب"/></>}</PageHead>
 <Panel><ul className="thread">{list.map(m=><li key={m.id} className={m.author_id===member.id?'mine':''}><p className="note">{m.name} · {dateTime(m.created_at)}</p><p className="prose">{m.body}</p></li>)}</ul>{r.status!=='resolved'?<ActionForm action="support.reply" hidden={{id}} submit="إرسال الرد" success="أُرسل الرد" fields={[{name:'body',label:'ردك',type:'textarea',max:5000}]}/>:<p className="note">أُغلق الطلب. افتح طلباً جديداً للمتابعة.</p>}</Panel></>;
}
