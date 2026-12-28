// Dedicated fresh real PostgreSQL cluster: exercise the actual VPS role init and HBA,
// certificate verification, SCRAM password authentication, migrations and runtime grants.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {requireRoleURL,verifyHostingRole} from '../../src/server/hosting.mjs';
const run=promisify(execFile);
test('VPS init script, migration and TLS-only HBA: restricted logins succeed, wrong password, CA and plaintext refused',async()=>{
 assert.equal(process.env.TEST_PG_TLS,'1');
 const base=new URL(process.env.TEST_PG_URL),superuser=new pg.Client({connectionString:base.href});await superuser.connect();
 const random=()=>randomBytes(32).toString('hex'),passwords={abyar_owner:random(),abyar_app:random(),abyar_worker:random()};
 const roleURL=role=>{const u=new URL(base);u.username=role;u.password=passwords[role];u.pathname='/abyar';return u;};
 const clients=[],temp=await mkdtemp(path.join(tmpdir(),'abyar-worker-health-'));
 try{
  await superuser.query('CREATE DATABASE abyar');
  // The same initialization shell script used by the official Postgres container.
  await run('sh',['deploy/db-init.sh'],{env:{...process.env,PATH:process.env.PG_BIN+':'+process.env.PATH,PGHOST:base.hostname,PGPORT:base.port,PGSSLMODE:'verify-full',PGSSLROOTCERT:base.searchParams.get('sslrootcert'),ABYAR_OWNER_PASSWORD:passwords.abyar_owner,ABYAR_APP_PASSWORD:passwords.abyar_app,ABYAR_WORKER_PASSWORD:passwords.abyar_worker}});
  const file=(await superuser.query('SHOW hba_file')).rows[0].hba_file;
  await writeFile(file,await readFile('deploy/pg_hba.conf'));
  await superuser.query('SELECT pg_reload_conf()');
  await new Promise(r=>setTimeout(r,400));
  await run(process.execPath,['scripts/migrate.mjs'],{env:{...process.env,MIGRATION_DATABASE_URL:roleURL('abyar_owner').href}});
  for(const role of Object.keys(passwords)){
   const url=roleURL(role);requireRoleURL(url.href,role);
   const c=new pg.Client({connectionString:url.href,connectionTimeoutMillis:5000});clients.push(c);await c.connect();
   await verifyHostingRole((s,p)=>c.query(s,p),role);
  }
  const heartbeat=path.join(temp,'beat'),env={...process.env,NODE_ENV:'production',APP_STAGE:'staging',APP_ORIGIN:'https://staging.example.invalid',PRODUCTION_APPROVED:'false',WORKER_DATABASE_URL:roleURL('abyar_worker').href,SMTP_APPROVED:'false',WORKER_HEARTBEAT_FILE:heartbeat};
  await run(process.execPath,['scripts/hosting-check.mjs','worker'],{env});
  await run(process.execPath,['scripts/worker.mjs','--once'],{env});
  await run(process.execPath,['scripts/worker-health.mjs'],{env});
  await writeFile(heartbeat,String(Date.now()-700000));
  await assert.rejects(run(process.execPath,['scripts/worker-health.mjs'],{env}));
  for(const mutate of [
   u=>u.searchParams.delete('sslrootcert'),
   u=>u.password=random(),
   u=>{u.searchParams.delete('sslrootcert');u.searchParams.set('sslmode','disable');}
  ]){
   const bad=roleURL('abyar_app');mutate(bad);
   const c=new pg.Client({connectionString:bad.href,connectionTimeoutMillis:5000});
   try{await assert.rejects(c.connect());}finally{await c.end().catch(()=>{});}
  }
 }finally{await Promise.all(clients.map(c=>c.end().catch(()=>{})));await superuser.end();await rm(temp,{recursive:true,force:true});}
});
