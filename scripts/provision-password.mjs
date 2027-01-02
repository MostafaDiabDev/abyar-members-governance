// Offline owner-only initial issuance / explicitly authorized recovery.
// Credentials are supplied through a protected environment file, never arguments or stdout.
import pg from 'pg';
import {normalizeUsername,validPassword,hashPassword} from '../src/server/passwords.mjs';
const {MIGRATION_DATABASE_URL,AUTH_MODE,MAINTENANCE_CONFIRMED,CREDENTIAL_MEMBER_NUMBER,CREDENTIAL_USERNAME,CREDENTIAL_TEMP_PASSWORD,CREDENTIAL_RECOVERY_REFERENCE}=process.env;
const technical=process.env.CREDENTIAL_KIND==='technical';
if(process.env.CREDENTIAL_KIND&&!['member','technical'].includes(process.env.CREDENTIAL_KIND))throw Error('Invalid credential subject kind');
const username=normalizeUsername(CREDENTIAL_USERNAME),reference=CREDENTIAL_RECOVERY_REFERENCE?.trim();
if(AUTH_MODE!=='password'||MAINTENANCE_CONFIRMED!=='true'||!MIGRATION_DATABASE_URL||(!technical&&!CREDENTIAL_MEMBER_NUMBER?.trim())||(technical&&(CREDENTIAL_MEMBER_NUMBER||!reference||reference.length<5||reference.length>200))||!username||!validPassword(CREDENTIAL_TEMP_PASSWORD,username))throw Error('Protected offline password issuance configuration required');
const digest=await hashPassword(CREDENTIAL_TEMP_PASSWORD);
const db=new pg.Client({connectionString:MIGRATION_DATABASE_URL});await db.connect();
try{
 await db.query('BEGIN');
 const {rows:[m]}=await db.query(technical?"SELECT id,username FROM portal.members WHERE status='technical' FOR NO KEY UPDATE":"SELECT id,username FROM portal.members WHERE member_no=$1 AND status='active' FOR NO KEY UPDATE",technical?[]:[CREDENTIAL_MEMBER_NUMBER]);
 if(!m||(m.username&&(!reference||reference.length<5||reference.length>200)))throw Error('Member or authorized recovery reference required');
 await db.query("UPDATE portal.members SET username=$2,password_hash=$3,password_temp_expires_at=now()+interval '7 days',auth_version=auth_version+1 WHERE id=$1",[m.id,username,digest]);
 await db.query('UPDATE portal.sessions SET revoked_at=now() WHERE member_id=$1 AND revoked_at IS NULL',[m.id]);
 await db.query("UPDATE portal.login_flows SET stage='locked' WHERE member_id=$1 AND stage NOT IN ('complete','locked')",[m.id]);
 // The owner is not a member actor; preserve the subject and reference, never secrets.
 await db.query("INSERT INTO portal.audit_events(action,entity_type,entity_id,details) VALUES($1,'member',$2,$3)",[m.username?'member.credentials_recovered_offline':'member.credentials_issued_offline',m.id,JSON.stringify({reference:reference||'initial offline issuance'})]);
 await db.query('COMMIT');console.log('Temporary credentials issued. TOTP enrollment and governance history unchanged. Remove the protected input file.');
}catch{await db.query('ROLLBACK');console.error('Credential issuance failed. Check member, unique username, mode and authorized recovery reference.');process.exitCode=1;}finally{await db.end();}
