// Full drill on disposable databases: backup -> tamper check -> restore -> migrate -> compare content and protections.
import test from 'node:test';import assert from 'node:assert/strict';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {mkdtemp,writeFile,readFile,rm,cp} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';import pg from 'pg';
import {world} from '../helpers/db.mjs';import {createStorage} from '../../src/server/storage.mjs';import {uploadDocument} from '../../src/server/files.mjs';
const run=promisify(execFile),w=await world(),tmp=await mkdtemp(path.join(os.tmpdir(),'abyar-drill-')),key=path.join(tmp,'key'),src=path.join(tmp,'src'),fk=randomBytes(32),target=w.name+'_r',owner=new URL(w.urls('abyar_owner')),dest=new URL(owner);dest.pathname='/'+target;
const digest=async c=>{const t=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='portal' ORDER BY 1")).rows,o={};for(const {tablename:n} of t)o[n]=(await c.query(`SELECT count(*)::int AS n,md5(coalesce(string_agg(x::text,'|' ORDER BY x::text),'')) AS h FROM portal.${n} x`)).rows[0];return o;};
test('backup and restore drill',async()=>{
 await writeFile(key,randomBytes(32).toString('hex'));const storage=createStorage({dir:src,key:fk}),up=await uploadDocument(w.auth,w.admin.token,Buffer.from('%PDF-1.4 drill'),'d.pdf',{purpose:'document',title:'مستند',category:'report',scope:'all'},{storage,scanner:{scan:async()=>'clean'}});
 await w.act(w.admin,'shares.record',{memberId:w.member.id,kind:'contribution',quantity:'3',amount:'300.30',effectiveOn:'2026-01-01',reason:'اختبار',reference:'R'});
 const t0=Date.now(),env={...process.env,BACKUP_KEY_FILE:key},out=(await run('scripts/backup.sh',[tmp],{env:{...env,BACKUP_DATABASE_URL:owner.href,FILE_STORAGE_DIR:src}})).stdout.trim();
 assert(!(await readFile(out+'/database.enc')).includes(w.member.email));const before=await digest(w.pg);
 await w.su?.query('SELECT 1');const su=new pg.Client({connectionString:process.env.TEST_PG_URL});await su.connect();await su.query(`CREATE DATABASE ${target} OWNER abyar_owner`);
 const renv={...env,RESTORE_DATABASE_URL:dest.href,RESTORE_FILES_DIR:path.join(tmp,'dst')},bad=path.join(tmp,'bad');await cp(out,bad,{recursive:true});const b=await readFile(bad+'/database.enc');b[b.length-1]^=1;await writeFile(bad+'/database.enc',b);
 await assert.rejects(run('scripts/restore.sh',[bad],{env:renv}),e=>e.code===2);await assert.rejects(run('scripts/restore.sh',[out],{env:{...renv,RESTORE_DATABASE_URL:owner.href}}),e=>e.code===3);
 await run('scripts/restore.sh',[out],{env:renv});await run(process.execPath,['scripts/migrate.mjs'],{env:{...process.env,MIGRATION_DATABASE_URL:dest.href}});console.log('backup+restore ms:',Date.now()-t0);
 const r=new pg.Client({connectionString:dest.href});await r.connect();assert.deepEqual(await digest(r),before);await assert.rejects(r.query('UPDATE portal.share_entries SET amount_sar=1'),/immutable/);
 const app=new URL(dest);app.username='abyar_app';const a=new pg.Client({connectionString:app.href});await a.connect();assert.equal((await a.query('SELECT 1 FROM portal.share_entries')).rows.length,0,'RLS survives restore');await assert.rejects(a.query('CREATE TEMP TABLE x(i int)'));
 const k=(await r.query('SELECT storage_key FROM portal.document_versions WHERE id=$1',[up.versionId])).rows[0].storage_key;assert((await createStorage({dir:path.join(tmp,'dst'),key:fk}).get(k)).equals(Buffer.from('%PDF-1.4 drill')));
 await a.end();await r.end();await su.query(`DROP DATABASE ${target}`);await su.end();
});
test.after(async()=>{await rm(tmp,{recursive:true,force:true});await w.close();});
