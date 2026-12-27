// One-time offline bootstrap. Never use production PII in development. Values read only from secure environment.
import pg from 'pg';
import {normalizePhone} from '../src/server/auth.mjs';
const {MIGRATION_DATABASE_URL,BOOTSTRAP_ADMIN_NAME,BOOTSTRAP_ADMIN_PHONE,BOOTSTRAP_ADMIN_EMAIL,BOOTSTRAP_ADMIN_NUMBER}=process.env;
const phone=normalizePhone(BOOTSTRAP_ADMIN_PHONE),email=BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
if(!MIGRATION_DATABASE_URL||!BOOTSTRAP_ADMIN_NAME?.trim()||!BOOTSTRAP_ADMIN_NUMBER?.trim()||!phone||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||''))throw Error('Bootstrap configuration incomplete');
const db=new pg.Client({connectionString:MIGRATION_DATABASE_URL});await db.connect();
try{
 await db.query('BEGIN');
 await db.query('LOCK TABLE portal.members IN SHARE ROW EXCLUSIVE MODE');
 if((await db.query('SELECT 1 FROM portal.members WHERE is_admin')).rows.length)throw Error('Administrator already exists');
 const row=(await db.query('INSERT INTO portal.members(member_no,name,phone,email,is_board,is_admin) VALUES($1,$2,$3,$4,true,true) RETURNING id',[BOOTSTRAP_ADMIN_NUMBER,BOOTSTRAP_ADMIN_NAME,phone,email])).rows[0];
 await db.query("INSERT INTO portal.audit_events(actor_id,action,entity_type) VALUES($1,'admin.bootstrapped','membership')",[row.id]);
 await db.query('COMMIT');console.log('Administrator created; normal verification required.');
}catch(e){await db.query('ROLLBACK');console.error('Bootstrap failed.');process.exitCode=1;}finally{await db.end();}
