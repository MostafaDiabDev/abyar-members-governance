import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {execFileSync} from 'node:child_process';
import {validStagingHost,validProductionHost,initConfig} from '../deploy/init-config.mjs';
import {requireHostingStage,requireRoleURL,verifyHostingRole} from '../src/server/hosting.mjs';
import {testDb} from './helpers/db.mjs';
test('VPS generator creates separated roles, distinct keys, private permissions and verified database CA; never overwrites',async()=>{
 const tmp=await mkdtemp(path.join(tmpdir(),'abyar-vps-test-')),dir=path.join(tmp,'config');
 try{
  for(const host of ['example.com','staging.example.com/path','staging.foo','staging.-x.com','staging.example.com;bad'])assert(!validStagingHost(host));
  assert(validStagingHost('staging.example.com'));
  assert.throws(()=>initConfig('example.com',dir));
  initConfig('staging.example.com',dir);
  const read=async n=>parseEnv(await readFile(path.join(dir,n),'utf8'));
  const w=await read('web.env'),k=await read('worker.env'),o=await read('owner.env'),d=await read('db.env');
  assert.equal(w.PRODUCTION_APPROVED,'false');assert.equal(k.PRODUCTION_APPROVED,'false');assert.equal(w.APP_STAGE,'staging');assert.equal(w.TWILIO_API_KEY,'');
  assert.equal(w.WHATSAPP_APPROVED,'false');assert.equal(k.SMTP_APPROVED,'false');
  for(const n of ['MIGRATION_DATABASE_URL','WORKER_DATABASE_URL','BACKUP_KEY_FILE'])assert(!Object.hasOwn(w,n));
  for(const n of ['DATABASE_URL','TOTP_ENCRYPTION_KEY','FILE_ENCRYPTION_KEY','MIGRATION_DATABASE_URL'])assert(!Object.hasOwn(k,n));
  assert.notEqual(d.ABYAR_APP_PASSWORD,d.ABYAR_OWNER_PASSWORD);assert.notEqual(d.ABYAR_APP_PASSWORD,d.ABYAR_WORKER_PASSWORD);assert.notEqual(w.TOTP_ENCRYPTION_KEY,w.FILE_ENCRYPTION_KEY);
  assert.equal(o.FILE_ENCRYPTION_KEY,w.FILE_ENCRYPTION_KEY);
  requireRoleURL(w.DATABASE_URL,'abyar_app');requireRoleURL(k.WORKER_DATABASE_URL,'abyar_worker');requireRoleURL(o.MIGRATION_DATABASE_URL,'abyar_owner');
  assert.equal((await stat(dir)).mode&0o777,0o700);assert.equal((await stat(path.join(dir,'web.env'))).mode&0o777,0o600);
  assert.match(execFileSync('openssl',['verify','-CAfile',path.join(dir,'tls/db-ca.crt'),'-verify_hostname','db',path.join(dir,'tls/server.crt')],{encoding:'utf8'}),/OK/);
  assert.throws(()=>execFileSync('openssl',['verify','-CAfile',path.join(dir,'tls/db-ca.crt'),'-verify_hostname','other',path.join(dir,'tls/server.crt')],{stdio:'ignore'}));
  assert.throws(()=>initConfig('staging.example.com',dir),/already exists/);
  assert.equal((await read('web.env')).FILE_ENCRYPTION_KEY,w.FILE_ENCRYPTION_KEY);
 }finally{await rm(tmp,{recursive:true,force:true});}
});
test('hosting stage and database URL reject insecure configurations and privileged roles',()=>{
 const env={NODE_ENV:'production',APP_ORIGIN:'https://staging.example.com',APP_STAGE:'staging',PRODUCTION_APPROVED:'false'};
 assert.equal(requireHostingStage(env).origin.hostname,'staging.example.com');
 for(const origin of ['https://admin:pass@staging.example.com','https://staging.example.com/path','https://staging.example.com/?x=1','http://staging.example.com','https://portal.example.com'])assert.throws(()=>requireHostingStage({...env,APP_ORIGIN:origin}));
 assert.throws(()=>requireHostingStage({...env,APP_STAGE:''}));assert.throws(()=>requireHostingStage({...env,PRODUCTION_APPROVED:'true'}));
 for(const url of ['postgres://postgres@db/abyar?sslmode=verify-full','postgres://abyar_app@db/abyar?sslmode=require','postgres://abyar_app@db/abyar','postgres://abyar_app@db/abyar?sslmode=verify-full&sslmode=disable','postgres://abyar_app@db/abyar?sslmode=verify-full&ssl=false']) assert.throws(()=>requireRoleURL(url,'abyar_app'));
 assert(requireRoleURL('postgresql://abyar_app@db/abyar?sslmode=verify-full','abyar_app'));
});
test('actual PostgreSQL metadata verifies owner, restricted app and restricted worker; wrong roles or missing TLS rejected',{skip:!process.env.TEST_PG_URL&&'requires real PostgreSQL'},async()=>{
 const w=await testDb();
 try{
  await verifyHostingRole((s,p)=>w.pg.query(s,p),'abyar_owner',{tls:false});
  await w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls:false}));
  await verifyHostingRole((s,p)=>w.worker.query(s,p),'abyar_worker',{tls:false});
  await assert.rejects(w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_worker',{tls:false})),/Unexpected/);
  await assert.rejects(w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls:true})),/Unexpected/);
  await w.pg.query('GRANT UPDATE ON portal.votes TO abyar_app');
  await assert.rejects(w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls:false})),/Unexpected application grants/);
  await w.pg.query('REVOKE UPDATE ON portal.votes FROM abyar_app');
  await w.pg.query('GRANT UPDATE ON portal.portfolio_disclosures TO abyar_app');
  await assert.rejects(w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls:false})),/Unexpected application grants/);
  await w.pg.query('REVOKE UPDATE ON portal.portfolio_disclosures FROM abyar_app');
  await w.pg.query('ALTER TABLE portal.portfolio_disclosures DISABLE ROW LEVEL SECURITY');
  await assert.rejects(w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls:false})),/Unexpected application grants/);
  await w.pg.query('ALTER TABLE portal.portfolio_disclosures ENABLE ROW LEVEL SECURITY');
  await w.pg.query('GRANT INSERT ON portal.institutional_history TO abyar_app');
  await assert.rejects(w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls:false})),/Unexpected application grants/);
  await w.pg.query('REVOKE INSERT ON portal.institutional_history FROM abyar_app');
  await w.pg.query('ALTER TABLE portal.institutional_items DISABLE ROW LEVEL SECURITY');
  await assert.rejects(w.db.tx(c=>verifyHostingRole((s,p)=>c.query(s,p),'abyar_app',{tls:false})),/Unexpected application grants/);
  await w.pg.query('ALTER TABLE portal.institutional_items ENABLE ROW LEVEL SECURITY');
  await w.pg.query('GRANT SELECT ON portal.members TO abyar_worker');
  await assert.rejects(verifyHostingRole((s,p)=>w.worker.query(s,p),'abyar_worker',{tls:false}),/Unexpected worker grants/);
 }finally{await w.close();}
});

test('production configuration is only a protected unapproved plan',async()=>{
 const parent=await mkdtemp(path.join(tmpdir(),'abyar-prod-plan-'));const dir=path.join(parent,'config');
 try{
  for(const host of ['staging.example.com','staging-1.example.com','dev.example.com','127.0.0.1','a.local','a.test','x.example.com/path'])assert(!validProductionHost(host));
  assert(validProductionHost('portal.example.com'));
  initConfig('portal.example.com',dir,'production');
  for(const kind of ['web','worker','owner']){
   const env=await readFile(path.join(dir,kind+'.env'),'utf8');
   assert.match(env,/^APP_STAGE=production$/m);
   assert.match(env,/^APP_ORIGIN=https:\/\/portal.example.com$/m);
   assert.match(env,/^PRODUCTION_APPROVED=false$/m);
  }
  assert.throws(()=>initConfig('portal.example.com',dir,'production'),/already exists/);
 }finally{await rm(parent,{recursive:true,force:true});}
});
