import Link from 'next/link';
import {load} from '../../../src/server/portal.mjs';
import {rows,one} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Empty,Pager,dateTime} from '../../../src/ui/kit.jsx';
import {ActionButton,ActionForm} from '../../../src/ui/forms.jsx';
import {sourceHref} from '../../../src/domain/labels.mjs';
export default async function Page({searchParams}){
 const page=Math.max(1,parseInt((await searchParams).page)||1),{data:d}=await load('member',async(c,m)=>({list:await rows(c,'SELECT id,title,source_type,source_id,read_at,created_at FROM notifications WHERE member_id=$1 ORDER BY created_at DESC,id LIMIT 30 OFFSET $2',[m.id,(page-1)*30]),total:(await one(c,'SELECT count(*)::int AS n FROM notifications WHERE member_id=$1',[m.id])).n,pref:(await one(c,'SELECT email_enabled FROM notification_preferences WHERE member_id=$1',[m.id]))?.email_enabled??false,on:(await one(c,"SELECT setting_enabled('notifications.email') AS x")).x}));
 return <><PageHead title="الإشعارات">{d.list.some(n=>!n.read_at)&&<ActionButton action="notifications.read" label="تعليم الكل كمقروء" tone="secondary"/>}</PageHead>
 <Panel>{d.list.length?<ul className="list">{d.list.map(n=><li key={n.id} className={n.read_at?'':'unread'}><div><h3><Link href={sourceHref(n.source_type,n.source_id)}>{n.title}</Link></h3><span className="note">{dateTime(n.created_at)}{!n.read_at&&' · غير مقروء'}</span></div>{!n.read_at&&<ActionButton action="notifications.read" body={{id:n.id}} label="مقروء"/>}</li>)}</ul>:<Empty title="لا توجد إشعارات"/>}<Pager page={page} total={d.total} size={30} href={p=>'/notifications?page='+p}/></Panel>
 <Panel title="التفضيلات"><p>الإشعارات داخل المنصة مفعلة دائماً. {d.on?'رسائل البريد لا تتضمن أي تفاصيل، بل تنبيهاً بوجود إشعار.':'إشعارات البريد غير مفعلة على مستوى المنصة حالياً، ويُطبق اختيارك عند تفعيلها.'}</p><ActionForm action="notifications.preferences" reset={false} fields={[{name:'emailEnabled',type:'checkbox',label:'أرغب باستقبال تنبيه عبر البريد المسجل',value:d.pref}]}/></Panel></>;
}
