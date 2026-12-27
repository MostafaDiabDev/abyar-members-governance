import {load} from '../../../src/server/portal.mjs';
import {rows} from '../../../src/server/modules/common.mjs';
import {PageHead,Panel,Empty,date} from '../../../src/ui/kit.jsx';
export default async function Page(){const {data}=await load('member',c=>rows(c,'SELECT id,title,body,audience,published_at FROM news WHERE published_at<=now() AND archived_at IS NULL ORDER BY published_at DESC LIMIT 50'));
 return <><PageHead title="الأخبار"/>{data.length?data.map(n=><Panel key={n.id} title={n.title}><p className="note">{date(n.published_at)}{n.audience==='board'&&' · خاص بمجلس الإدارة'}</p><p className="prose">{n.body}</p></Panel>):<Panel><Empty title="لا توجد أخبار منشورة"/></Panel>}</>;}
