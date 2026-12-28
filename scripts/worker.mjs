// Background worker. Uses its own login (abyar_worker) which can execute three functions and read no table.
// SMTP is disabled until an owner explicitly approves both transport configuration and the database policy.
import pg from 'pg';
import {writeFile} from 'node:fs/promises';
import {requireHostingStage,requireRoleURL,verifyHostingRole} from '../src/server/hosting.mjs';
import {runCycle} from '../src/server/worker.mjs';
import {log} from '../src/server/log.mjs';
import {emailTransportConfig,createEmailTransport} from '../src/server/email-transport.mjs';
const {localTest}=requireHostingStage();
requireRoleURL(process.env.WORKER_DATABASE_URL,'abyar_worker',{tls:process.env.NODE_ENV==='production'&&!localTest});
const cfg=emailTransportConfig();const transport=cfg?createEmailTransport(cfg):null;
if(!process.env.WORKER_DATABASE_URL)throw Error('WORKER_DATABASE_URL required');
const pool=new pg.Pool({connectionString:process.env.WORKER_DATABASE_URL,max:1,connectionTimeoutMillis:5000,statement_timeout:15000});pool.on('error',e=>log('worker.pool_error',{kind:e.code||'connection'}));
{const c=await pool.connect();try{await verifyHostingRole((s,p)=>c.query(s,p),'abyar_worker',{tls:process.env.NODE_ENV==='production'&&!localTest});}finally{c.release();}}
const once=process.argv.includes('--once');let stop=false,wake=()=>{};for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>{stop=true;wake();});
do{
 try{await runCycle({query:(q,p)=>pool.query(q,p),transport,origin:cfg?.origin,log});await writeFile(process.env.WORKER_HEARTBEAT_FILE||'/tmp/abyar-worker-heartbeat',String(Date.now()),{mode:0o600});}catch(e){log('worker.failed',{kind:e.code||e.constructor.name});if(once)process.exitCode=1;}
 if(!once&&!stop)await new Promise(r=>{const timer=setTimeout(r,60000);wake=()=>{clearTimeout(timer);r();};});
}while(!once&&!stop);
transport?.close();await pool.end();
