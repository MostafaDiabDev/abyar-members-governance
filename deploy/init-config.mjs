// Generate isolated staging or production-plan config; approvals are always false. No services started.
import {mkdirSync,writeFileSync,rmSync,existsSync,chmodSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
export function validStagingHost(host){
 return typeof host==='string' && host.length<=253 && host.split('.').length>=3 && /^staging(?:-[a-z0-9]+)?$/.test(host.split('.')[0]) && host.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x));
}
export function validProductionHost(host){
 return typeof host==='string' && host.length<=253 && host.split('.').length>=2 && /^[a-z]{2,63}$/.test(host.split('.').at(-1)) && !/^(staging|test|dev)(?:-|$)/.test(host.split('.')[0]) && !['local','localhost','invalid','test'].includes(host.split('.').at(-1)) && host.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x));
}
const random=()=>randomBytes(32).toString('hex'),key=()=>randomBytes(32).toString('base64');
export function initConfig(host,dir=path.join(root,'config'),stage='staging'){
 if(!['staging','production'].includes(stage)||(stage==='staging'?!validStagingHost(host):!validProductionHost(host)))throw Error('Use a valid dedicated DNS hostname for the selected stage');
 if(existsSync(dir))throw Error('Configuration already exists; refusing to overwrite keys or passwords');
 const owner=random(),app=random(),worker=random(),superpass=random(),totp=key(),file=key(),origin='https://'+host;
 const url=(role,password)=>'postgresql://'+role+':'+password+'@db:5432/abyar?sslmode=verify-full&sslrootcert=/certs/db-ca.crt';
 const shared={APP_ORIGIN:origin,APP_STAGE:stage,PRODUCTION_APPROVED:'false'};
 const write=(name,body,mode=0o600)=>writeFileSync(path.join(dir,name),body,{flag:'wx',mode});
 const env=(name,vars)=>write(name,Object.entries(vars).map(([k,v])=>k+'='+v).join('\n')+'\n');
 mkdirSync(dir,{mode:0o700});
 try{
  mkdirSync(path.join(dir,'tls'),{mode:0o700});
  env('edge.env',{ABYAR_HOST:host});
  env('db.env',{POSTGRES_USER:'postgres',POSTGRES_DB:'abyar',POSTGRES_PASSWORD:superpass,ABYAR_OWNER_PASSWORD:owner,ABYAR_APP_PASSWORD:app,ABYAR_WORKER_PASSWORD:worker});
  env('web.env',{...shared,AUTH_MODE:'password',DATABASE_URL:url('abyar_app',app),TOTP_ENCRYPTION_KEY:totp,TWILIO_API_KEY:'',TWILIO_API_SECRET:'',TWILIO_PHONE_VERIFY_SERVICE_SID:'',TWILIO_EMAIL_VERIFY_SERVICE_SID:'',PHONE_CHANNEL:'sms',WHATSAPP_APPROVED:'false',SMS_DAILY_LIMIT:'200',EMAIL_DAILY_LIMIT:'200',TRUSTED_PROXY_HOPS:'1',FILE_STORAGE_BACKEND:'local',FILE_STORAGE_DIR:'/data/files',FILE_ENCRYPTION_KEY:file,CLAMAV_HOST:'clamav',CLAMAV_PORT:'3310'});
  env('worker.env',{...shared,WORKER_DATABASE_URL:url('abyar_worker',worker),SMTP_APPROVED:'false',SMTP_HOST:'',SMTP_PORT:'587',SMTP_FROM:'',SMTP_USER:'',SMTP_PASSWORD:'',WORKER_HEARTBEAT_FILE:'/tmp/abyar-worker-heartbeat'});
  const ownerUrl=url('abyar_owner',owner);
  env('owner.env',{...shared,AUTH_MODE:'password',MIGRATION_DATABASE_URL:ownerUrl,BACKUP_DATABASE_URL:ownerUrl,TOTP_ENCRYPTION_KEY:totp,FILE_STORAGE_BACKEND:'local',FILE_STORAGE_DIR:'/data/files',FILE_ENCRYPTION_KEY:file,BACKUP_KEY_FILE:'/run/abyar-backup/key',MAINTENANCE_CONFIRMED:'false'});
  write('backup-key',randomBytes(48).toString('base64')+'\n',0o444);
  chmodSync(path.join(dir,'backup-key'),0o444); // only the protected parent is traversable; owner container may have another UID
  write('bootstrap.env.example','BOOTSTRAP_KIND=director\nBOOTSTRAP_ADMIN_NAME=\nBOOTSTRAP_ADMIN_NUMBER=\nBOOTSTRAP_ADMIN_PHONE=\nBOOTSTRAP_ADMIN_EMAIL=\nBOOTSTRAP_ADMIN_USERNAME=\nBOOTSTRAP_ADMIN_TEMP_PASSWORD=\n');
  const tls=path.join(dir,'tls'),run=args=>execFileSync('openssl',args,{cwd:tls,stdio:['ignore','ignore','pipe']});
  write('tls/server.ext','subjectAltName=DNS:db\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n');
  run(['req','-x509','-newkey','rsa:3072','-nodes','-sha256','-days','3650','-subj','/CN=ABYAR database private CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign','-keyout','ca.key','-out','db-ca.crt']);
  run(['req','-newkey','rsa:2048','-nodes','-subj','/CN=db','-keyout','server.key','-out','server.csr']);
  run(['x509','-req','-in','server.csr','-CA','db-ca.crt','-CAkey','ca.key','-CAcreateserial','-days','825','-sha256','-extfile','server.ext','-out','server.crt']);
  run(['verify','-CAfile','db-ca.crt','-verify_hostname','db','server.crt']);
  for(const name of ['ca.key','server.key'])chmodSync(path.join(tls,name),0o600);
  for(const name of ['db-ca.crt','server.crt'])chmodSync(path.join(tls,name),0o644);
  for(const name of ['server.csr','server.ext','db-ca.srl'])rmSync(path.join(tls,name),{force:true});
 }catch{rmSync(dir,{recursive:true,force:true});throw Error('Configuration generation failed; no Docker services started');}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{initConfig(process.argv[2],undefined,process.argv[3]||'staging');console.log('Protected configuration generated. Approval remains false; no service started.');}
 catch(e){console.error(e.message);process.exitCode=1;}
}
