import Link from 'next/link';
import {load} from '../../../src/server/portal.mjs';
import {rows} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Badge,dateTime} from '../../../src/ui/kit.jsx';
import {DialogForm} from '../../../src/ui/forms.jsx';
import * as L from '../../../src/domain/labels.mjs';
export default async function Page(){const {data}=await load('member',(c,m)=>rows(c,'SELECT id,subject,kind,status,created_at FROM support_requests WHERE member_id=$1 ORDER BY created_at DESC',[m.id]));
 return <><PageHead title="الدعم" sub="تواصل خاص بينك وبين الإدارة؛ للاستفسارات والأفكار والمقترحات. لا ترسل رموز التحقق أو كلمات سر."><DialogForm label="طلب جديد" title="طلب دعم جديد" submit="إرسال" action="support.create" success="أُرسل طلبك" next="/support/{id}" fields={[{name:'kind',label:'نوع الطلب',type:'select',options:L.options(L.supportKind)},{name:'subject',label:'الموضوع',max:200},{name:'body',label:'التفاصيل',type:'textarea',max:5000}]}/></PageHead>
 <Panel><Table caption="طلبات الدعم" empty="لم تقدم أي طلب" head={['الموضوع','النوع','التاريخ','الحالة']} rows={data.map(r=>({key:r.id,cells:[<Link key="l" href={'/support/'+r.id}>{r.subject}</Link>,L.supportKind[r.kind]??r.kind,dateTime(r.created_at),<Badge key="b" of={L.supportStatus[r.status]}/>]}))}/></Panel></>;}
