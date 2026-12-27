// Background worker. Uses its own login (abyar_worker) which can execute three functions and read no table.
// No email transport is shipped: provider choice is an open decision (O06), so the outbox is left untouched.
import pg from 'pg';
import {runCycle} from '../src/server/worker.mjs';
import {log} from '../src/server/log.mjs';
if(!process.env.WORKER_DATABASE_URL)throw Error('WORKER_DATABASE_URL required');
const pool=new pg.Pool({connectionString:process.env.WORKER_DATABASE_URL,max:1});pool.on('error',e=>log('worker.pool_error',{kind:e.code||'connection'}));
const once=process.argv.includes('--once');let stop=false,wake=()=>{};for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>{stop=true;wake();});
do{
 try{await runCycle({query:(q,p)=>pool.query(q,p),log});}catch(e){log('worker.failed',{kind:e.code||e.constructor.name});if(once)process.exitCode=1;}
 if(!once&&!stop)await new Promise(r=>{wake=r;setTimeout(r,60000);});
}while(!once&&!stop);
await pool.end();
