// Same suite, two engines: embedded PGlite by default, a real PostgreSQL server when TEST_PG_URL is set (npm run test:pg).
import {readFile,readdir} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {createAuth} from '../../src/server/auth.mjs';
import {runAction} from '../../src/server/actions.mjs';
const root=new URL('../../',import.meta.url);
async function provision(url){
 const {default:pg}=await import('pg');const name='abyar_test_'+randomBytes(6).toString('hex'),su=new pg.Client({connectionString:url});await su.connect();
 for(const role of ['abyar_owner','abyar_app','abyar_worker'])await su.query(`DO $$ BEGIN CREATE ROLE ${role} LOGIN; EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`);
 await su.query(`CREATE DATABASE ${name} OWNER abyar_owner`);
 const as=role=>{const u=new URL(url);u.username=role;u.pathname='/'+name;return u.href;};
 // The real migration script, executed as a non-superuser owner.
 await promisify(execFile)(process.execPath,['scripts/migrate.mjs'],{cwd:root,env:{...process.env,MIGRATION_DATABASE_URL:as('abyar_owner')}});
 return {pg,su,name,as};
}
export async function testDb(){
 if(process.env.TEST_PG_URL){
  const {pg,su,name,as}=await provision(process.env.TEST_PG_URL),owner=new pg.Pool({connectionString:as('abyar_owner'),max:3}),app=new pg.Pool({connectionString:as('abyar_app'),max:20}),worker=new pg.Pool({connectionString:as('abyar_worker'),max:2});
  return {real:true,urls:as,name,pg:owner,worker,db:{async tx(fn){const c=await app.connect();try{await c.query('BEGIN');await c.query('SET LOCAL search_path=portal,pg_catalog');const r=await fn(c);await c.query('COMMIT');return r;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}},
   async close(){for(const p of [owner,app,worker])await p.end();for(let i=0;i<200&&(await su.query('SELECT 1 FROM pg_stat_activity WHERE datname=$1',[name])).rows.length;i++)await new Promise(r=>setTimeout(r,10));await su.query(`DROP DATABASE ${name}`);await su.end();}};
 }
 const {PGlite}=await import('@electric-sql/pglite'),pg=new PGlite();
 for(const f of (await readdir(new URL('db/migrations/',root))).sort())await pg.exec('BEGIN;'+await readFile(new URL('db/migrations/'+f,root),'utf8')+'COMMIT;');
 await pg.exec('CREATE ROLE abyar_app NOLOGIN;CREATE ROLE abyar_worker NOLOGIN;'+await readFile(new URL('db/grants.sql',root),'utf8'));
 const as=(role,fn)=>pg.transaction(async c=>{await c.query('SET LOCAL ROLE '+role);await c.query('SET LOCAL search_path=portal,pg_catalog');return fn(c);});
 return {real:false,pg,worker:{query:(q,p)=>as('abyar_worker',c=>c.query(q,p))},db:{tx:fn=>as('abyar_app',fn)},close:()=>pg.close()};
}
export const fakeProvider=()=>({sent:[],codes:new Map(),async send(kind,to){const sid=kind+'-'+this.sent.length;this.sent.push({kind,to,sid});this.codes.set(sid,kind==='phone'?'111111':'222222');return sid;},async check(kind,sid,code){if(this.codes.get(sid)!==code)return false;this.codes.delete(sid);return true;}});
// Synthetic world: administrator, second board member, third board member and two ordinary members, all logged in.
export async function world(){
 const env=await testDb(),provider=fakeProvider(),key=randomBytes(32),events=[],log=(e,d)=>events.push([e,d]),auth=createAuth({db:env.db,provider,key,log});
 const deps={provider,log};let n=0;
 const add=async(name,board=false,admin=false)=>{const no=String(++n).padStart(3,'0'),phone='+9665000001'+no.slice(1),email=`w${no}@example.invalid`;const r=(await env.pg.query('INSERT INTO portal.members(member_no,name,phone,email,is_board,is_admin) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',['T'+no,name,phone,email,board,admin])).rows[0];return {id:r.id,no:'T'+no,name,phone,email};};
 const login=async m=>{await env.pg.query("DELETE FROM portal.auth_limits");const a=await auth.begin(m.phone);await auth.check(a.token,'222222');await auth.selectChannel(a.token,'sms');const r=await auth.check(a.token,'111111');m.token=r.token;return m;};
 const people={admin:await add('مدير تجريبي',true,true),board:await add('عضو مجلس تجريبي',true),board2:await add('عضو مجلس ثان',true),member:await add('عضو تجريبي'),other:await add('عضو آخر')};
 for(const p of Object.values(people))await login(p);
 const act=(who,name,body={})=>runAction(auth,who.token,name,body,deps);
 return {...env,...people,auth,provider,deps,events,key,add,login,act};
}
const pad=x=>String(x).padStart(2,'0');
// Riyadh wall-clock string, as produced by a datetime-local input.
export const at=min=>{const d=new Date(Date.now()+min*6e4+108e5);return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;};
export const code=c=>e=>{if(e.code===c)return true;throw e;};
