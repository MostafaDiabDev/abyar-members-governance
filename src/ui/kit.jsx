import Link from 'next/link';
const tz='Asia/Riyadh',loc='ar-SA-u-ca-gregory-nu-latn';
const fmt=o=>{const f=new Intl.DateTimeFormat(loc,{timeZone:tz,...o});return d=>d?f.format(new Date(d)):'—';};
export const date=fmt({dateStyle:'medium'}),dateTime=fmt({dateStyle:'medium',timeStyle:'short'}),time=fmt({timeStyle:'short'}),weekday=fmt({weekday:'long',day:'numeric',month:'long'});
// Groups a decimal string without ever converting money to a float.
export const num=s=>{if(s===null||s===undefined||s==='')return '—';const [w,f]=String(s).split('.');return w.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(f?'.'+f:'');};
export const Ltr=({children})=><bdi dir="ltr" className="ltr">{children}</bdi>;
export const money=s=><><Ltr>{num(s)}</Ltr> <span className="unit">ر.س</span></>;
export const localInput=d=>new Date(new Date(d).getTime()+108e5).toISOString().slice(0,16);
export const Badge=({of,tone='neutral',children})=>{const [t,c]=of||[children,tone];return <span className={'badge '+c}>{t}</span>;};
export function PageHead({title,sub,back,children}){return <div className="page-head"><div>{back&&<Link className="back" href={back[0]}>{back[1]}</Link>}<h1>{title}</h1>{sub&&<p className="sub">{sub}</p>}</div>{children&&<div className="actions">{children}</div>}</div>;}
export const Panel=({title,action,children,flush})=><section className={'panel'+(flush?' flush':'')}>{title&&<div className="panel-head"><h2>{title}</h2>{action}</div>}{children}</section>;
export const Empty=({title,children})=><div className="empty"><strong>{title}</strong>{children&&<p>{children}</p>}</div>;
export const Notice=({tone='info',children})=><div className={'notice '+tone}>{children}</div>;
export const Stats=({items})=><dl className="stats">{items.map(({label,value,note,href})=><div key={label}><dt>{href?<Link href={href}>{label}</Link>:label}</dt><dd>{value}</dd>{note&&<dd className="note">{note}</dd>}</div>)}</dl>;
export const Facts=({items})=><dl className="facts">{items.filter(x=>x&&x[1]!==null&&x[1]!==undefined&&x[1]!=='').map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>;
// Collapses to labelled rows on small screens; each cell carries its header.
export function Table({caption,head,rows,empty}){
 if(!rows.length)return <Empty title={empty||'لا توجد بيانات'}/>;
 return <div className="table-wrap" tabIndex={0} role="region" aria-label={caption}><table><caption className="sr">{caption}</caption><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h||<span className="sr">إجراءات</span>}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.key}>{r.cells.map((x,i)=><td key={i} data-label={head[i]||undefined}>{x}</td>)}</tr>)}</tbody></table></div>;
}
export function Pager({page,total,size,href}){const last=Math.max(1,Math.ceil(total/size));if(last===1)return null;return <nav className="pager" aria-label="الصفحات">{page>1?<Link href={href(page-1)}>السابق</Link>:<span/>}<span>صفحة {page} من {last}</span>{page<last?<Link href={href(page+1)}>التالي</Link>:<span/>}</nav>;}
// Single-hue magnitude bars with direct labels; the numbers are always readable as text.
export function Tally({snapshot}){const max=Math.max(1,snapshot.voted);return <ul className="tally">{snapshot.options.map(o=><li key={o.id}><span>{o.label}</span><progress max={max} value={o.count} aria-hidden="true"/><strong>{o.count}</strong><span className="unit">{Math.round(o.count/max*100)}%</span></li>)}</ul>;}
export function Calendar({month,events,href}){
 const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)),days=new Date(Date.UTC(y,m,0)).getUTCDate(),lead=first.getUTCDay(),shift=n=>new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);
 const key=d=>new Date(new Date(d).getTime()+108e5).toISOString().slice(0,10),today=key(new Date()),cells=[...Array(lead).fill(null),...Array.from({length:days},(_,i)=>i+1)];while(cells.length%7)cells.push(null);
 return <div className="calendar"><div className="cal-nav"><Link href={href(shift(-1))}>الشهر السابق</Link><strong>{fmt({month:'long',year:'numeric'})(first)}</strong><Link href={href(shift(1))}>الشهر التالي</Link></div>
  <table><caption className="sr">تقويم الاجتماعات</caption><thead><tr>{['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'].map(d=><th key={d} scope="col">{d}</th>)}</tr></thead><tbody>{Array.from({length:cells.length/7},(_,w)=><tr key={w}>{cells.slice(w*7,w*7+7).map((d,i)=>{const k=d&&month+'-'+String(d).padStart(2,'0'),ev=events.filter(e=>key(e.starts_at)===k);return <td key={i} className={k===today?'today':d?'':'pad'}>{d&&<span className="day">{d}</span>}{ev.map(e=><Link key={e.id} className={'event '+e.status} href={e.href} title={e.title}><span>{e.title}</span></Link>)}</td>;})}</tr>)}</tbody></table></div>;
}
