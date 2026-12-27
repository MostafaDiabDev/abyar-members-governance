import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {Secret,TOTP} from 'otpauth';
function totp(secret,label){return new TOTP({issuer:'Abyar',label,algorithm:'SHA1',digits:6,period:30,secret:Secret.fromBase32(secret)});}
export function encryptSecret(secret,key,memberId){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from(memberId)); const data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
 return [iv,cipher.getAuthTag(),data].map(x=>x.toString('base64url')).join('.');
}
export function decryptSecret(value,key,memberId){
 const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64url'));
 const decipher=createDecipheriv('aes-256-gcm',key,iv); decipher.setAAD(Buffer.from(memberId)); decipher.setAuthTag(tag);
 return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8');
}
export function newTotp(label){const secret=new Secret({size:20}).base32;return {secret,uri:totp(secret,label).toString()};}
export function validateTotp(secret,code,lastStep,now=Date.now()){
 if(!/^\d{6}$/.test(code)) return null;
 const delta=totp(secret,'member').validate({token:code,window:1,timestamp:now});
 if(delta===null)return null;
 const step=Math.floor(now/30000)+delta;return lastStep===null||step>Number(lastStep)?step:null;
}
