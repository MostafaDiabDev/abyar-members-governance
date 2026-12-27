import Link from 'next/link';
import {load} from '../../../src/server/portal.mjs';
import {rows} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Badge,Calendar,dateTime,localInput} from '../../../src/ui/kit.jsx';
import * as L from '../../../src/domain/labels.mjs';
export default async function Page({searchParams}){
 const q=(await searchParams).month,month=/^20\d\d-(0[1-9]|1[0-2])$/.test(q||'')?q:localInput(new Date()).slice(0,7);
 const {data}=await load('member',async(c,m)=>({list:await rows(c,'SELECT m.id,m.title,m.kind,m.starts_at,m.status,i.response,a.present FROM meetings m JOIN meeting_invites i ON i.meeting_id=m.id AND i.member_id=$1 LEFT JOIN attendance a ON a.meeting_id=m.id AND a.member_id=$1 ORDER BY m.starts_at DESC LIMIT 200',[m.id])}));
 return <><PageHead title="الاجتماعات" sub="الاجتماعات المدعو إليها. الرد على الدعوة لا يعد حضوراً؛ الحضور تسجله الإدارة وقت الانعقاد."/><Panel><Calendar month={month} href={x=>'/meetings?month='+x} events={data.list.map(e=>({...e,href:'/meetings/'+e.id}))}/></Panel>
 <Panel title="السجل"><Table caption="الاجتماعات" empty="لم تُدع إلى أي اجتماع بعد" head={['الاجتماع','النوع','الموعد','الحالة','ردي','الحضور']} rows={data.list.map(m=>({key:m.id,cells:[<Link key="l" href={'/meetings/'+m.id}>{m.title}</Link>,L.meetingKind[m.kind],dateTime(m.starts_at),<Badge key="s" of={L.meetingStatus[m.status]}/>,<Badge key="r" of={L.rsvp[m.response]}/>,m.present===null?'—':m.present?'حاضر':'غائب']}))}/></Panel></>;
}
