import Link from 'next/link';
import {load} from '../../../../src/server/portal.mjs';
import {rows} from '../../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Badge,dateTime} from '../../../../src/ui/kit.jsx';
import * as L from '../../../../src/domain/labels.mjs';
export default async function Page(){
 const {data}=await load('admin',c=>rows(c,"SELECT m.id,m.title,m.kind,m.starts_at,m.status,(SELECT count(*)::int FROM meeting_invites i WHERE i.meeting_id=m.id) AS n,(SELECT count(*)::int FROM meeting_invites i WHERE i.meeting_id=m.id AND response='accepted') AS yes,(SELECT count(*)::int FROM attendance a WHERE a.meeting_id=m.id AND present) AS present FROM meetings m ORDER BY m.starts_at DESC LIMIT 200"));
 return <><PageHead title="إدارة الاجتماعات"><Link className="button" href="/admin/meetings/new">اجتماع جديد</Link></PageHead><Panel><Table caption="الاجتماعات" empty="لم يُنشأ أي اجتماع بعد" head={['الاجتماع','النوع','الموعد','الحالة','قبلوا الدعوة','الحضور الفعلي']} rows={data.map(m=>({key:m.id,cells:[<Link key="l" href={'/admin/meetings/'+m.id}>{m.title}</Link>,L.meetingKind[m.kind],dateTime(m.starts_at),<Badge key="b" of={L.meetingStatus[m.status]}/>,m.n?`${m.yes} من ${m.n}`:'—',m.status==='held'?`${m.present} من ${m.n}`:'—']}))}/></Panel></>;
}
