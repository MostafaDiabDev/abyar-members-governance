import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createCipheriv,createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import path from 'node:path';import {tmpdir} from 'node:os';
import {makeKeyring,configuredKeyring,seal,openEnvelope} from '../src/server/keyring.mjs';
import {encryptSecret,decryptSecret,rotateSecret,readSecret} from '../src/server/totp.mjs';
import {createStorage} from '../src/server/storage.mjs';
import {emailTransportConfig,createEmailTransport} from '../src/server/email-transport.mjs';
import {filesConfig,config} from '../src/server/config.mjs';
import {maintainFiles,rotateTotp} from '../src/server/crypto-maintenance.mjs';
import {world} from './helpers/db.mjs';

const old=randomBytes(32),next=randomBytes(32),ring=makeKeyring({active:'v2',keys:{v2:next},legacy:old});
const b64=b=>b.toString('base64'),sha=b=>createHash('sha256').update(b).digest('hex');
const data=Buffer.from('%PDF-1.4 synthetic document');
function legacy(data,id,key=old){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(id));
 const body=Buffer.concat([cipher.update(data),cipher.final()]);
 return [iv,cipher.getAuthTag(),body];
}
test('versioned file and TOTP envelope authenticates context, owner and key version; reads legacy',()=>{
 const id=randomUUID(),secret='JBSWY3DPEHPK3PXP',legacyValue=legacy(Buffer.from(secret),id).map(b=>b.toString('base64url')).join('.');
 assert.equal(decryptSecret(legacyValue,ring,id),secret);
 const fresh=encryptSecret(secret,ring,id);
 assert.equal(readSecret(fresh,ring,id).keyId,'v2');assert.equal(decryptSecret(fresh,ring,id),secret);
 assert.equal(rotateSecret(fresh,ring,id),fresh);assert.equal(decryptSecret(rotateSecret(legacyValue,ring,id),ring,id),secret);
 assert.throws(()=>decryptSecret(fresh,ring,randomUUID()));assert.throws(()=>decryptSecret(fresh,old,id));
 const raw=seal(data,ring,'file',id),bad=Buffer.from(raw);bad[bad.length-1]^=1;
 assert(openEnvelope(raw,ring,'file',id).data.equals(data));assert.throws(()=>openEnvelope(bad,ring,'file',id));
 assert.throws(()=>openEnvelope(raw,ring,'totp',id));assert.throws(()=>openEnvelope(raw,ring,'file',randomUUID()));
 assert(openEnvelope(Buffer.concat(legacy(data,id)),ring,'file',id,{legacy:true}).data.equals(data));
 assert.throws(()=>openEnvelope(Buffer.concat(legacy(data,id)),makeKeyring({active:'v2',keys:{v2:next}}),'file',id,{legacy:true}));
});
test('keyring config fails closed on missing active, conflicting or reused keys and unapproved providers',()=>{
 assert.throws(()=>configuredKeyring({TOTP_KEYRING:JSON.stringify({v2:b64(next)})},'TOTP'));
 assert.throws(()=>makeKeyring({active:'x',keys:{v2:next}}));assert.throws(()=>makeKeyring({active:'v2',keys:{v2:next},legacy:next}));
 assert.throws(()=>filesConfig({FILE_STORAGE_DIR:'/tmp/x',FILE_ENCRYPTION_KEY:b64(old)},ring));
 assert.throws(()=>filesConfig({FILE_STORAGE_BACKEND:'s3',FILE_ENCRYPTION_KEY:b64(randomBytes(32)),FILE_S3_BUCKET:'private-bucket',FILE_S3_REGION:'test',FILE_S3_ENDPOINT:'http://example.invalid'}));
 const env={TOTP_ENCRYPTION_KEY:b64(old),TWILIO_API_KEY:'x',TWILIO_API_SECRET:'y',TWILIO_PHONE_VERIFY_SERVICE_SID:'a',TWILIO_EMAIL_VERIFY_SERVICE_SID:'b'};
 assert.throws(()=>config({...env,PHONE_CHANNEL:'whatsapp'}));assert.equal(config({...env,PHONE_CHANNEL:'whatsapp',WHATSAPP_APPROVED:'true'}).channel,'whatsapp');assert.deepEqual(config(env).phoneChannels,['sms']);assert.deepEqual(config({...env,WHATSAPP_APPROVED:'true'}).phoneChannels,['sms','whatsapp']);
 assert.equal(config({...env,FILE_STORAGE_BACKEND:'local'}).files,null);
});
class FakeS3{
 objects=new Map();versions=true;calls=[];fail=null;
 async send(cmd){
  const n=cmd.constructor.name,i=cmd.input;this.calls.push({n,input:i});
  if(this.fail)throw this.fail;
  if(n==='GetBucketVersioningCommand')return {Status:this.versions?'Enabled':'Suspended'};
  const obj=this.objects.get(i.Key);
  if(n==='GetObjectCommand'){
   if(!obj)throw Object.assign(Error('missing'),{name:'NoSuchKey'});
   return {Body:(async function*(){yield obj.raw;})(),ContentLength:obj.raw.length,VersionId:obj.version,ETag:obj.etag};
  }
  if(n==='PutObjectCommand'){
   if((i.IfNoneMatch==='*'&&obj)||(i.IfMatch&&obj?.etag!==i.IfMatch))throw Object.assign(Error('conflict'),{name:'PreconditionFailed'});
   const raw=Buffer.from(i.Body),version=randomUUID(),etag=sha(raw);this.objects.set(i.Key,{raw,version,etag});return {VersionId:version,ETag:etag};
  }
  if(n==='HeadObjectCommand'){if(!obj)throw Object.assign(Error('missing'),{name:'NoSuchKey'});return {VersionId:obj.version};}
  if(n==='DeleteObjectCommand'){if(i.VersionId===obj?.version)this.objects.delete(i.Key);return {};}
  throw Error(n);
 }
}
const s3={bucket:'test-private-bucket',prefix:'abyar-private/',region:'test'};
test('S3 adapter: versioning required, ciphertext only, stable IDs, exact-version cleanup and no unsafe fallback',async()=>{
 const client=new FakeS3(),store=createStorage({backend:'s3',s3,key:ring},{client});
 client.versions=false;await assert.rejects(store.put(data),/versioning/);client.versions=true;
 const id=await store.put(data);assert((await store.get(id)).equals(data));
 const key=s3.prefix+id.slice(0,2)+'/'+id;assert(!client.objects.get(key).raw.includes(data));
 const put=client.calls.find(c=>c.n==='PutObjectCommand');assert.equal(put.input.IfNoneMatch,'*');assert(!Object.hasOwn(put.input,'ACL'));
 await assert.rejects(store.get('../x'),/bad storage key/);
 const another=createStorage({backend:'s3',s3,key:ring},{client});await assert.rejects(another.remove(id),/receipt/);
 await store.remove(id);await assert.rejects(store.get(id),/missing/);
 const second=await store.put(data),secondKey=s3.prefix+second.slice(0,2)+'/'+second,original=client.objects.get(secondKey).version;
 // If an object was replaced after our write, cleanup must never delete that other version.
 client.objects.get(secondKey).version=randomUUID();await store.remove(second);assert(client.objects.has(secondKey));
 assert.equal(client.calls.at(-1).input.VersionId,original);
});
test('local legacy migration to versioned S3, rotation, idempotent copies and hybrid failure behavior',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'abyar-legacy-')),id=randomUUID(),target=path.join(dir,id.slice(0,2),id);
 try{
  await mkdir(path.dirname(target));const legacyRaw=Buffer.concat(legacy(data,id));await writeFile(target,legacyRaw);
  const local=createStorage({dir,key:ring}),client=new FakeS3(),remote=createStorage({backend:'s3',s3,key:ring},{client}),hybrid=createStorage({backend:'hybrid',dir,s3,key:ring},{client});
  assert((await hybrid.get(id)).equals(data));assert.deepEqual(await local.verify(id,sha(data)),{keyId:'legacy',version:0});
  client.fail=Object.assign(Error('forbidden'),{name:'AccessDenied'});await assert.rejects(hybrid.get(id),/forbidden/);client.fail=null;
  await assert.rejects(remote.copyFrom(local,id,'0'.repeat(64)),/integrity/);
  await remote.copyFrom(local,id,sha(data));await remote.copyFrom(local,id,sha(data));assert((await remote.get(id)).equals(data));
  assert((await readFile(target)).equals(legacyRaw)); // Original remains on disk.
  const objectKey=s3.prefix+id.slice(0,2)+'/'+id;
  const original=Buffer.from(client.objects.get(objectKey).raw);client.objects.get(objectKey).raw[original.length-1]^=1;await assert.rejects(hybrid.get(id));client.objects.get(objectKey).raw=original;
  assert.equal(await local.rotate(id,sha(data)),true);assert.equal(await local.rotate(id,sha(data)),false);assert.deepEqual(await local.verify(id,sha(data)),{keyId:'v2',version:1});
  const newer=makeKeyring({active:'v3',keys:{v3:randomBytes(32),v2:next},legacy:old}),rotating=createStorage({backend:'s3',s3,key:newer},{client});
  assert.equal(await rotating.rotate(id,sha(data)),true);assert.equal((await rotating.verify(id,sha(data))).keyId,'v3');
  assert(client.calls.some(c=>c.n==='PutObjectCommand'&&c.input.IfMatch));
  const result=await maintainFiles({query:async()=>({rows:[{storage_key:id,sha256:sha(data)}]})},{source:rotating,mode:'verify'});
  assert.equal(result.checked,1);assert.equal(result.keys.v3,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('offline TOTP key rotation is dry-run by default, preserves replay counter and can be repeated',async()=>{
 const w=await world();const c=w.real?await w.pg.connect():w.pg;
 try{
  const value=legacy(Buffer.from('JBSWY3DPEHPK3PXP'),w.member.id).map(b=>b.toString('base64url')).join('.');
  await c.query("UPDATE portal.members SET totp_secret=$2,totp_last_step=10 WHERE id=$1",[w.member.id,value]);
  const before=await rotateTotp(c,ring);assert.equal(before.rotationNeeded,1);assert.equal(before.rotated,0);
  assert.equal((await c.query('SELECT totp_secret FROM portal.members WHERE id=$1',[w.member.id])).rows[0].totp_secret,value);
  const done=await rotateTotp(c,ring,{apply:true});assert.equal(done.rotated,1);
  const row=(await c.query('SELECT totp_secret,totp_last_step FROM portal.members WHERE id=$1',[w.member.id])).rows[0];
  assert.equal(decryptSecret(row.totp_secret,ring,w.member.id),'JBSWY3DPEHPK3PXP');assert.equal(Number(row.totp_last_step),10);
  assert.equal((await rotateTotp(c,ring,{apply:true})).rotated,0);
 }finally{if(w.real)c.release();await w.close();}
});
test('SMTP disabled by default, TLS required; generic text only and stable delivery ID',async()=>{
 const env={SMTP_HOST:'smtp.example.invalid',SMTP_PORT:'587',SMTP_FROM:'portal@example.invalid',SMTP_USER:'x',SMTP_PASSWORD:'y',APP_ORIGIN:'https://staging.example.invalid'};
 assert.equal(emailTransportConfig(env),null);assert.throws(()=>emailTransportConfig({...env,SMTP_APPROVED:'true',APP_ORIGIN:'http://example.invalid'}));
 let settings,mail;const transport=createEmailTransport(emailTransportConfig({...env,SMTP_APPROVED:'true'}),{create:x=>{settings=x;return {sendMail:async m=>{mail=m;return {accepted:[m.to]};}};}});
 const id=randomUUID();assert(await transport.send({to:'member@example.invalid',idempotencyKey:id,subject:'private',text:'private'}));
 assert(settings.requireTLS&&settings.tls.rejectUnauthorized);assert.equal(mail.messageId,'<'+id+'@example.invalid>');assert(!mail.text.includes('private'));assert(!mail.subject.includes('private'));
 assert.equal(await transport.send({to:'x\nBcc:x@example.invalid',idempotencyKey:id}),false);
});
