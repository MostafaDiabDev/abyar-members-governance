// Runs a command against a throw-away local PostgreSQL cluster (no container, no cloud). Usage: node scripts/pg-test.mjs <command...>
import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,rmSync,existsSync,readdirSync,chownSync,chmodSync} from 'node:fs';
import net from 'node:net';import os from 'node:os';import path from 'node:path';
const base='/usr/lib/postgresql',bin=process.env.PG_BIN||(existsSync(base)?path.join(base,readdirSync(base).sort((a,b)=>b-a)[0],'bin'):null);
if(!bin)throw Error('PostgreSQL server binaries not found; set PG_BIN');
const root=process.getuid?.()===0,dir=mkdtempSync(path.join(os.tmpdir(),'abyar-pg-'));
const ids=root?['-u','-g'].map(f=>+execFileSync('id',[f,'postgres'])):null;
if(root)chownSync(dir,...ids);
const run=(cmd,args)=>root?execFileSync('runuser',['-u','postgres','--',path.join(bin,cmd),...args],{cwd:dir,stdio:['ignore','ignore','inherit']}):execFileSync(path.join(bin,cmd),args,{cwd:dir,stdio:['ignore','ignore','inherit']});
const port=await new Promise(r=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const data=path.join(dir,'data');let code=1;
try{
 run('initdb',['-D',data,'-U','postgres','-A','trust','-E','UTF8','--locale=C']);
 let ssl='',query='';
 if(process.env.TEST_PG_TLS==='1'){
  const key=path.join(dir,'test-server.key'),cert=path.join(dir,'test-server.crt');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost','-keyout',key,'-out',cert],{stdio:'ignore'});
  chmodSync(key,0o600);chmodSync(cert,0o644);if(root){chownSync(key,...ids);chownSync(cert,...ids);}
  ssl=` -c ssl=on -c ssl_cert_file=${cert} -c ssl_key_file=${key}`;
  query='?sslmode=verify-full&sslrootcert='+encodeURIComponent(cert);
 }
 run('pg_ctl',['-D',data,'-w','-l',path.join(dir,'log'),'-o',`-p ${port} -k ${dir} -c listen_addresses=127.0.0.1 -c fsync=off${ssl}`,'start']);
 const [cmd,...args]=process.argv.slice(2),child=spawn(cmd,args,{stdio:'inherit',env:{...process.env,PG_BIN:bin,TEST_PG_URL:`postgres://postgres@127.0.0.1:${port}/postgres${query}`}});
 for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>child.kill(s));
 code=await new Promise(r=>child.on('exit',c=>r(c??1)));
}finally{try{run('pg_ctl',['-D',data,'-m','immediate','stop']);}catch{}rmSync(dir,{recursive:true,force:true});}
process.exitCode=code;
