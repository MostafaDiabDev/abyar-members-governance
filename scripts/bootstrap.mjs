// One-time offline bootstrap. Never use production PII in development. Values read only from secure environment.
import pg from 'pg';
import {normalizeUsername,validPassword,hashPassword} from '../src/server/passwords.mjs';
import {normalizePhone} from '../src/server/auth.mjs';
const {MIGRATION_DATABASE_URL,BOOTSTRAP_ADMIN_NAME,BOOTSTRAP_ADMIN_PHONE,BOOTSTRAP_ADMIN_EMAIL,BOOTSTRAP_ADMIN_NUMBER}=process.env;
const technical=process.env.BOOTSTRAP_KIND==='technical';
if(process.env.BOOTSTRAP_KIND&&!['technical','director'].includes(process.env.BOOTSTRAP_KIND))throw Error('Invalid bootstrap kind');
const phone=normalizePhone(BOOTSTRAP_ADMIN_PHONE),email=BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
if(!MIGRATION_DATABASE_URL||!BOOTSTRAP_ADMIN_NAME?.trim()||(!technical&&(!BOOTSTRAP_ADMIN_NUMBER?.trim()||!phone))||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||''))throw Error('Bootstrap configuration incomplete');
const mode=process.env.AUTH_MODE||'otp',username=normalizeUsername(process.env.BOOTSTRAP_ADMIN_USERNAME);
if(technical&&(mode!=='password'||BOOTSTRAP_ADMIN_NUMBER||BOOTSTRAP_ADMIN_PHONE))throw Error('Technical bootstrap requires password mode and no membership number or phone');
if(!['otp','password'].includes(mode))throw Error('Invalid AUTH_MODE');
if(mode==='password'&&(!username||!validPassword(process.env.BOOTSTRAP_ADMIN_TEMP_PASSWORD,username)))throw Error('Administrator username and temporary password required');
const digest=mode==='password'?await hashPassword(process.env.BOOTSTRAP_ADMIN_TEMP_PASSWORD):null;
const db=new pg.Client({connectionString:MIGRATION_DATABASE_URL});await db.connect();
try{
 await db.query('BEGIN');
 await db.query('LOCK TABLE portal.members IN SHARE ROW EXCLUSIVE MODE');
 if((await db.query(technical?'SELECT 1 FROM portal.members':'SELECT 1 FROM portal.members WHERE is_admin OR status IN (\'technical\',\'technical_disabled\')')).rows.length)throw Error('Bootstrap already closed');
 const row=(technical?await db.query("INSERT INTO portal.members(name,email,status,username,password_hash,password_temp_expires_at) VALUES($1,$2,'technical',$3,$4,now()+interval '7 days') RETURNING id",[BOOTSTRAP_ADMIN_NAME,email,username,digest]):await db.query("INSERT INTO portal.members(member_no,name,phone,email,is_board,is_admin,username,password_hash,password_temp_expires_at) VALUES($1,$2,$3,$4,true,true,$5,$6,CASE WHEN $6::text IS NULL THEN NULL ELSE now()+interval '7 days' END) RETURNING id",[BOOTSTRAP_ADMIN_NUMBER,BOOTSTRAP_ADMIN_NAME,phone,email,digest?username:null,digest])).rows[0];
 await db.query("INSERT INTO portal.audit_events(actor_id,action,entity_type) VALUES($1,$2,'membership')",[row.id,technical?'technical.bootstrapped':'admin.bootstrapped']);
 await db.query('COMMIT');console.log('Initial account created; normal verification required.');
}catch(e){await db.query('ROLLBACK');console.error('Bootstrap failed.');process.exitCode=1;}finally{await db.end();}
