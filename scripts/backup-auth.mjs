// Authenticate the encrypted manifest. The manifest authenticates each encrypted payload by SHA-256.
// Key material is read from the passphrase file and is never placed on the command line or in output.
import {readFile,writeFile} from 'node:fs/promises';
import {randomBytes,scryptSync,createHmac,timingSafeEqual} from 'node:crypto';
const [mode,manifest,auth,keyPath]=process.argv.slice(2);
if(!['sign','verify'].includes(mode)||!manifest||!auth||!keyPath)process.exit(2);
try{
 const pass=(await readFile(keyPath,'utf8')).split(/\r?\n/,1)[0];
 if(Buffer.byteLength(pass)<16)throw Error('backup passphrase too short');
 const body=await readFile(manifest);
 if(body.length>65536)throw Error('manifest too large');
 const make=salt=>createHmac('sha256',scryptSync(pass,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024}))
  .update('abyar-backup-auth-v1\0').update(body).digest();
 if(mode==='sign'){
  const salt=randomBytes(16),tag=make(salt);
  await writeFile(auth,JSON.stringify({version:1,salt:salt.toString('hex'),tag:tag.toString('hex')})+'\n',{flag:'wx',mode:0o600});
 }else{
  const data=JSON.parse(await readFile(auth,'utf8'));
  if(data.version!==1||!/^[a-f0-9]{32}$/.test(data.salt)||!/^[a-f0-9]{64}$/.test(data.tag)||!timingSafeEqual(make(Buffer.from(data.salt,'hex')),Buffer.from(data.tag,'hex')))throw Error('invalid backup authentication');
 }
}catch{console.error('Backup authentication failed.');process.exitCode=2;}
