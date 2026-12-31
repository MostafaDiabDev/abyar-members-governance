import Link from 'next/link';
import {redirect} from 'next/navigation';
import {portalSession,load} from '../../../src/server/portal.mjs';
import {rows,one} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Stats,Empty,Badge,Ltr,num,date,dateTime} from '../../../src/ui/kit.jsx';
import {ActionButton} from '../../../src/ui/forms.jsx';
import * as L from '../../../src/domain/labels.mjs';
export default async function Page(){
 if((await portalSession()).member.isTechnical)redirect('/technical');
 const {member,data:d}=await load('member',async(c,m)=>{await c.query('SELECT close_due_polls()');return {
  votes:await rows(c,"SELECT p.id,p.title,p.kind,p.closes_at FROM polls p JOIN eligible_voters e ON e.poll_id=p.id AND e.member_id=$1 WHERE p.status='published' AND p.opens_at<=now() AND p.closes_at>now() AND NOT EXISTS(SELECT 1 FROM votes v WHERE v.poll_id=p.id AND v.member_id=$1) ORDER BY p.closes_at",[m.id]),
  meetings:await rows(c,"SELECT m.id,m.title,m.starts_at,i.response FROM meetings m JOIN meeting_invites i ON i.meeting_id=m.id AND i.member_id=$1 WHERE m.status='scheduled' AND m.ends_at>now() ORDER BY m.starts_at LIMIT 4",[m.id]),
  shares:await one(c,'SELECT sum(quantity_delta)::text AS q,sum(amount_sar)::text AS a FROM share_entries WHERE member_id=$1',[m.id]),
  news:await rows(c,'SELECT id,title,published_at FROM news WHERE published_at<=now() AND archived_at IS NULL ORDER BY published_at DESC LIMIT 3'),
  decisions:await rows(c,"SELECT id,title,reference,status,published_at FROM resolutions WHERE published_at IS NOT NULL AND status<>'archived' ORDER BY published_at DESC LIMIT 3"),
  tasks:await rows(c,"SELECT id,title,due_on::text,status FROM action_items WHERE assignee_id=$1 AND status IN ('open','in_progress') ORDER BY due_on",[m.id])
 };});
 return <><PageHead title={'أهلاً، '+member.name} sub={d.votes.length?`بانتظار مشاركتك: ${L.count(d.votes.length,'تصويت واحد','تصويتان','تصويتات','تصويتاً')}.`:'لا توجد تصويتات تنتظر مشاركتك.'}/>
 <Stats items={[{label:'أسهمي المسجلة',value:<Ltr>{num(d.shares.q)}</Ltr>,href:'/portfolio'},{label:'مساهماتي (ر.س)',value:<Ltr>{num(d.shares.a)}</Ltr>,href:'/portfolio'},{label:'اجتماعات قادمة',value:d.meetings.length,href:'/meetings'},{label:'رقم العضوية',value:<Ltr>{member.memberNo}</Ltr>,href:'/profile'}]}/>
 <div className="columns"><div className="stack">
  <Panel title="تصويتات تنتظرك" action={<Link href="/polls">كل التصويتات</Link>}>{d.votes.length?<ul className="list">{d.votes.map(p=><li key={p.id}><div><h3><Link href={'/polls/'+p.id}>{p.title}</Link></h3><span className="note">{L.pollKind[p.kind]} · يغلق {dateTime(p.closes_at)}</span></div><Link className="button" href={'/polls/'+p.id}>صوّت</Link></li>)}</ul>:<Empty title="شاركت في كل التصويتات المفتوحة"/>}</Panel>
  <Panel title="الاجتماعات القادمة" action={<Link href="/meetings">التقويم</Link>}>{d.meetings.length?<ul className="list">{d.meetings.map(m=><li key={m.id}><div><h3><Link href={'/meetings/'+m.id}>{m.title}</Link></h3><span className="note">{dateTime(m.starts_at)}</span></div><Badge of={L.rsvp[m.response]}/></li>)}</ul>:<Empty title="لا توجد اجتماعات مجدولة"/>}</Panel>
  {d.tasks.length>0&&<Panel title="مهام المتابعة المسندة إليك"><ul className="list">{d.tasks.map(t=><li key={t.id}><div><h3>{t.title}</h3><span className="note">الاستحقاق {date(t.due_on)}</span></div><div className="row"><Badge of={L.taskStatus[t.status]}/>{t.status==='open'&&<ActionButton action="actions.set_status" body={{id:t.id,status:'in_progress'}} label="بدء"/>}<ActionButton action="actions.set_status" body={{id:t.id,status:'done'}} label="إنجاز"/></div></li>)}</ul></Panel>}
 </div><div className="stack">
  <Panel title="أحدث القرارات" action={<Link href="/minutes">الأرشيف</Link>}>{d.decisions.length?<ul className="list">{d.decisions.map(r=><li key={r.id}><div><h3>{r.title}</h3><span className="note">رقم <Ltr>{r.reference}</Ltr> · {date(r.published_at)}</span></div><Badge of={L.resolutionStatus[r.status]}/></li>)}</ul>:<Empty title="لا توجد قرارات منشورة"/>}</Panel>
  <Panel title="الأخبار" action={<Link href="/news">كل الأخبار</Link>}>{d.news.length?<ul className="list">{d.news.map(n=><li key={n.id}><div><h3><Link href="/news">{n.title}</Link></h3><span className="note">{date(n.published_at)}</span></div></li>)}</ul>:<Empty title="لا توجد أخبار منشورة"/>}</Panel>
 </div></div></>;
}
