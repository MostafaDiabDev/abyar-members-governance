import Link from 'next/link';
import {load} from '../../../../src/server/portal.mjs';
import {rows} from '../../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Badge,dateTime} from '../../../../src/ui/kit.jsx';
import * as L from '../../../../src/domain/labels.mjs';
export default async function Page(){const {data}=await load('admin',c=>rows(c,"SELECT r.id,r.subject,r.kind,r.status,r.created_at,m.name FROM support_requests r JOIN members m ON m.id=r.member_id ORDER BY r.status='resolved',r.created_at DESC LIMIT 200"));
 return <><PageHead title="طلبات الدعم"/><Panel><Table caption="طلبات الدعم" empty="لا توجد طلبات" head={['الموضوع','العضو','النوع','التاريخ','الحالة']} rows={data.map(r=>({key:r.id,cells:[<Link key="l" href={'/support/'+r.id}>{r.subject}</Link>,r.name,L.supportKind[r.kind]??r.kind,dateTime(r.created_at),<Badge key="b" of={L.supportStatus[r.status]}/>]}))}/></Panel></>;}
