import pg from 'pg';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const url=process.env.MIGRATION_DATABASE_URL;
if(!url)throw Error('MIGRATION_DATABASE_URL required');
const db=new pg.Client({connectionString:url});await db.connect();
try{
 await db.query('SELECT pg_advisory_lock(574821)');
 await db.query('CREATE TABLE IF NOT EXISTS public.abyar_migrations(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())');
 await db.query('REVOKE ALL ON public.abyar_migrations FROM PUBLIC');
 for(const name of (await readdir(new URL('../db/migrations/',import.meta.url))).filter(x=>x.endsWith('.sql')).sort()){
  const sql=await readFile(new URL('../db/migrations/'+name,import.meta.url),'utf8'), checksum=createHash('sha256').update(sql).digest('hex');
  const prev=(await db.query('SELECT checksum FROM public.abyar_migrations WHERE name=$1',[name])).rows[0];
  if(prev){if(prev.checksum!==checksum)throw Error('Migration checksum changed: '+name);continue;}
  await db.query('BEGIN');try{await db.query(sql);await db.query('INSERT INTO public.abyar_migrations(name,checksum) VALUES($1,$2)',[name,checksum]);await db.query('COMMIT');console.log('Applied '+name);}
  catch(e){await db.query('ROLLBACK');throw e;}
 }
 // Grants are idempotent and must follow every migration, otherwise new objects are unreachable (or over-privileged).
 if((await db.query("SELECT 1 FROM pg_roles WHERE rolname='abyar_app'")).rows.length){
  await db.query('BEGIN');try{await db.query(await readFile(new URL('../db/grants.sql',import.meta.url),'utf8'));await db.query('COMMIT');console.log('Applied grants');}catch(e){await db.query('ROLLBACK');throw e;}
 }else console.warn('Role abyar_app does not exist: create it, then run db:migrate again to apply grants.');
}catch(e){console.error('Migration failed:',e.code||e.message);process.exitCode=1;}finally{await db.end();}
