import Link from 'next/link';
import {load} from '../../../src/server/portal.mjs';
import {one} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Badge} from '../../../src/ui/kit.jsx';
import {DialogForm} from '../../../src/ui/forms.jsx';
export default async function Page(){
 const {member,m,data}=await load('technical',c=>one(c,"SELECT EXISTS(SELECT 1 FROM members WHERE member_no IS NOT NULL) AS closed"));
 const ready=member.totpEnabled&&m.verified_totp;
 return <><PageHead title="إعداد المنصة" sub="حساب إدارة تقني مستقل عن أعضاء الشركة ومجلس الإدارة"/>
 <Panel title="تسليم الإدارة للعميل">
 {data.closed?<><Badge tone="good">اكتمل إعداد المدير العام</Badge><p>يتولى المدير العام إدارة الأعضاء والحوكمة. لا يتيح هذا الحساب الاطلاع على سجلات الشركة أو إعادة تعيين كلمات مرور الأعضاء.</p></>:!ready?<><p>فعّل تطبيق المصادقة (Authenticator) وسجّل الدخول مجدداً برمزه قبل إنشاء حساب المدير العام.</p><Link href="/security" className="button">أمان الحساب</Link></>:<>
 <p>أنشئ حساب المدير العام الحقيقي مرة واحدة. سيصبح عضواً في مجلس الإدارة ويستطيع إضافة باقي الأعضاء. سلّم بيانات الدخول المؤقتة بشكل آمن، ويلزمه تغيير كلمة المرور عند أول دخول.</p>
 <DialogForm label="إضافة المدير العام" action="technical.create_director" submit="إنشاء الحساب" success="تم إنشاء المدير العام" fields={[
 {name:'name',label:'الاسم الكامل',max:150},{name:'memberNo',label:'رقم العضوية المعتمد',max:30,dir:'ltr'},{name:'joinedOn',label:'تاريخ الانضمام',type:'date'},
 {name:'phone',label:'رقم الجوال',type:'tel',dir:'ltr'},{name:'email',label:'البريد الإلكتروني',type:'email',dir:'ltr',max:254},
 {name:'username',label:'اسم المستخدم',dir:'ltr',max:40,autoComplete:'off'},{name:'temporaryPassword',label:'كلمة المرور المؤقتة',type:'password',dir:'ltr',min:15,max:128,autoComplete:'new-password'}]}/></>}
 </Panel><Panel title="حسابي"><p>يمكنك تغيير بيانات دخولك وتأمين حسابك، دون صلاحيات تصويت أو الاطلاع على المساهمات والمحاضر.</p><div className="row"><Link href="/profile" className="button secondary">بيانات الحساب</Link><Link href="/security" className="button secondary">الأمان والجلسات</Link></div></Panel></>;
}
