import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import pg from 'pg';
const root=new URL('../',import.meta.url);
test('real 0.5.0 -> 0.6.0 upgrade preserves prior disclosure, legacy financial rows and ledger, applies grants and is repeatable',{skip:!process.env.TEST_PG_URL&&'requires real PostgreSQL'},async()=>{
 const url=process.env.TEST_PG_URL,su=new pg.Client({connectionString:url}),name='abyar_upgrade_'+randomBytes(6).toString('hex');
 await su.connect();let db;
 try{
  for(const role of ['abyar_owner','abyar_app','abyar_worker'])await su.query(`DO $$ BEGIN CREATE ROLE ${role} LOGIN; EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`);
  await su.query('CREATE DATABASE '+name+' OWNER abyar_owner');
  const as=role=>{const u=new URL(url);u.username=role;u.pathname='/'+name;return u.href;};
  db=new pg.Client({connectionString:as('abyar_owner')});await db.connect();
  await db.query('CREATE TABLE public.abyar_migrations(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())');
  const files=(await readdir(new URL('db/migrations/',root))).sort().filter(x=>/^00[1-5]_/.test(x));
  assert.equal(files.length,5);
  for(const f of files){const sql=await readFile(new URL('db/migrations/'+f,root),'utf8');await db.query('BEGIN');await db.query(sql);await db.query('INSERT INTO public.abyar_migrations(name,checksum) VALUES($1,$2)',[f,createHash('sha256').update(sql).digest('hex')]);await db.query('COMMIT');}
  const before=(await db.query('SELECT name,checksum FROM public.abyar_migrations ORDER BY name')).rows;
  const m=(await db.query("INSERT INTO portal.members(member_no,name,phone,email,is_board,is_admin) VALUES('SYN','Synthetic','+966500000001','synthetic@example.invalid',true,true) RETURNING id")).rows[0].id;
  await db.query("INSERT INTO portal.share_entries(member_id,quantity_delta,amount_sar,effective_at,reason,reference,actor_id) VALUES($1,1,13.55,now(),'synthetic','old',$1)",[m]);
  await db.query("INSERT INTO portal.dividends(member_id,year,amount_sar,reference) VALUES($1,2026,1.23,'old fixture')",[m]);
  await db.query("INSERT INTO portal.portfolio_disclosures(member_id,kind,effective_on,amount,reference,actor_id) VALUES($1,'valuation','2026-01-01',12.3456,'old approved synthetic fixture',$1)",[m]);
  await db.query('GRANT USAGE ON SCHEMA portal TO abyar_app; GRANT SELECT ON portal.dividends TO abyar_app');
  const migrate=()=>promisify(execFile)(process.execPath,['scripts/migrate.mjs'],{cwd:root,env:{...process.env,MIGRATION_DATABASE_URL:as('abyar_owner')}});
  await db.query("INSERT INTO portal.login_flows(token_hash,member_id,auth_version,stage,phone_sid,expires_at) VALUES('legacy',$1,1,'email','legacy-sid',now()+interval '10 minutes')",[m]);
  await migrate();await migrate();
  assert.equal((await db.query("SELECT stage FROM portal.login_flows WHERE token_hash='legacy'")).rows[0].stage,'locked');
  const after=(await db.query('SELECT name,checksum FROM public.abyar_migrations ORDER BY name')).rows;
  assert.deepEqual(after.slice(0,5),before);assert.equal(after.length,9);assert.match(after[4].name,/005_member_disclosures/);assert.match(after[5].name,/006_institutional_workspace/);assert.match(after[6].name,/007_email_first_login/);assert.match(after[7].name,/008_temporary_password_login/);assert.match(after[8].name,/009_technical_super_admin/);
  assert.deepEqual((await db.query('SELECT username,password_hash FROM portal.members WHERE id=$1',[m])).rows[0],{username:null,password_hash:null});
  assert.equal((await db.query('SELECT amount_sar::text FROM portal.share_entries WHERE member_id=$1',[m])).rows[0].amount_sar,'13.55');
  assert.equal((await db.query('SELECT amount_sar::text FROM portal.dividends WHERE member_id=$1',[m])).rows[0].amount_sar,'1.23');
  assert.equal((await db.query("SELECT has_table_privilege('abyar_app','portal.dividends','SELECT') AS v")).rows[0].v,false);
  assert.equal((await db.query("SELECT amount::text AS n FROM portal.portfolio_disclosures WHERE member_id=$1",[m])).rows[0].n,'12.3456');
  assert.equal((await db.query("SELECT portal.setting_enabled('policy.portfolio_disclosure') AS v")).rows[0].v,false);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM portal.institutional_spaces')).rows[0].n,0);
  assert.equal((await db.query("SELECT portal.setting_enabled('policy.institutional_workspace') AS v")).rows[0].v,false);
 }finally{if(db)await db.end();await su.query('DROP DATABASE IF EXISTS '+name);await su.end();}
});
