import Security from '../../../src/ui/security.jsx';
import {load} from '../../../src/server/portal.mjs';
import {rows} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Table,Badge,dateTime} from '../../../src/ui/kit.jsx';
import {ActionButton} from '../../../src/ui/forms.jsx';
export default async function Page(){
 const {member,m,data}=await load('account',(c,u)=>rows(c,'SELECT s.public_id,s.device,s.created_at,s.last_seen,s.verified_totp FROM sessions s JOIN members m ON m.id=s.member_id WHERE s.member_id=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND s.auth_version=m.auth_version AND s.last_seen>now()-interval \'20 minutes\' ORDER BY s.last_seen DESC',[u.id]));
 return <><PageHead title="أمان الحساب" sub={m.auth_method==='password'?'الدخول باسم المستخدم وكلمة المرور، ثم رمز تطبيق المصادقة إن كان مفعلاً.':'الدخول يتطلب التحقق من بريدك ثم جوالك، ثم رمز تطبيق المصادقة إن كان مفعلاً.'}/><Security enabled={member.totpEnabled} passwordMode={m.auth_method==='password'}/>
 <Panel title="الجلسات النشطة" action={data.length>1&&<ActionButton action="sessions.revoke_others" label="إنهاء الجلسات الأخرى" success="أُنهيت الجلسات الأخرى"/>}><Table caption="الجلسات النشطة" head={['الجهاز','بدأت','آخر نشاط','']} rows={data.map(s=>({key:s.public_id,cells:[s.device||'غير معروف',dateTime(s.created_at),dateTime(s.last_seen),s.public_id===m.public_id?<Badge key="b" tone="info">هذه الجلسة</Badge>:<ActionButton key="r" action="sessions.revoke" body={{id:s.public_id}} label="إنهاء"/>]}))}/></Panel></>;
}
