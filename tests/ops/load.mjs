// 50 concurrent synthetic members browsing the real optimized build for ~20 s, then all voting at once. Measures this machine only.
import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {hash} from '../../src/server/auth.mjs';import {start} from '../e2e/harness.mjs';
const s=await start(),{w,url,}=s,N=50,users=[];
try{
 for(let i=0;i<N;i++){const token=randomBytes(32).toString('base64url'),id=(await w.pg.query("INSERT INTO portal.members(member_no,name,phone,email) VALUES($1,$2,$3,$4) RETURNING id",['L'+i,'حمل '+i,'+96653000'+String(1000+i),`l${i}@example.invalid`])).rows[0].id;await w.pg.query("INSERT INTO portal.sessions(token_hash,member_id,auth_version,expires_at) VALUES($1,$2,1,now()+interval '1 hour')",[hash(token),id]);users.push(token);}
 const at=(await import('../helpers/db.mjs')).at,id=(await w.act(w.admin,'polls.save',{title:'حمل',kind:'survey',audience:'all',options:'أ\nب',opensAt:at(-5),closesAt:at(60),documentIds:[]})).id;await w.act(w.admin,'polls.publish',{id});const opt=(await w.pg.query('SELECT id FROM portal.poll_options WHERE poll_id=$1',[id])).rows[0].id;
 const pages=['/dashboard','/polls','/polls/'+id,'/portfolio','/documents','/meetings'],ms=[];let errors=0;
 const get=async(t,p,rec=true)=>{const a=performance.now(),r=await fetch(url+p,{headers:{Cookie:'abyar-session='+t}}),b=await r.text();if(r.status!==200||!b.includes('حمل '))errors++;if(rec)ms.push(performance.now()-a);};
 for(const p of pages)await get(users[0],p,false);const end=Date.now()+20000;
 // Think time 0.5-1.5 s per user, i.e. people reading, not a stress maximum.
 await Promise.all(users.map(async(t,i)=>{await new Promise(r=>setTimeout(r,i*20));for(let k=i;Date.now()<end;k++){await get(t,pages[k%pages.length]);await new Promise(r=>setTimeout(r,500+Math.random()*1000));}}));
 ms.sort((a,b)=>a-b);const q=p=>Math.round(ms[Math.floor(ms.length*p)]),t0=performance.now(),votes=await Promise.all(users.map(t=>fetch(url+'/api/votes',{method:'POST',headers:{'Content-Type':'application/json',Origin:url,Cookie:'abyar-session='+t},body:JSON.stringify({pollId:id,optionId:opt})}).then(r=>r.status)));
 console.log(JSON.stringify({users:N,requests:ms.length,errors,p50:q(.5),p95:q(.95),max:Math.round(ms.at(-1)),burst_votes_ok:votes.filter(x=>x===200).length,burst_ms:Math.round(performance.now()-t0)}));
 assert.equal(errors,0);assert(votes.every(x=>x===200));assert.equal((await w.pg.query('SELECT count(*)::int AS n FROM portal.votes WHERE poll_id=$1',[id])).rows[0].n,N);assert(q(.95)<=800,'p95 target 800 ms');
}finally{await s.stop();}
