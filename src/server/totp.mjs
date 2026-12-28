import {seal,openEnvelope,asKeyring} from './keyring.mjs';
import {Secret,TOTP} from 'otpauth';
function totp(secret,label){return new TOTP({issuer:'Abyar',label,algorithm:'SHA1',digits:6,period:30,secret:Secret.fromBase32(secret)});}
export function encryptSecret(secret,key,memberId){
 return 'v1.'+seal(Buffer.from(secret,'utf8'),key,'totp',memberId).toString('base64url');
}
export function readSecret(value,key,memberId){
 if(typeof value!=='string')throw Error('invalid authenticator ciphertext');
 const parts=value.split('.');
 if(parts.length===2&&parts[0]==='v1'&&/^[A-Za-z0-9_-]+$/.test(parts[1]))return openEnvelope(Buffer.from(parts[1],'base64url'),key,'totp',memberId);
 if(parts.length!==3||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))throw Error('invalid authenticator ciphertext');
 const [iv,tag,data]=parts.map(x=>Buffer.from(x,'base64url'));
 if(iv.length!==12||tag.length!==16)throw Error('invalid legacy authenticator ciphertext');
 return openEnvelope(Buffer.concat([iv,tag,data]),key,'totp',memberId,{legacy:true});
}
export function decryptSecret(value,key,memberId){return readSecret(value,key,memberId).data.toString('utf8');}
export function rotateSecret(value,key,memberId){
 const old=readSecret(value,key,memberId);
 return old.version===1&&old.keyId===asKeyring(key).active?value:encryptSecret(old.data.toString('utf8'),key,memberId);
}
export function newTotp(label){const secret=new Secret({size:20}).base32;return {secret,uri:totp(secret,label).toString()};}
export function validateTotp(secret,code,lastStep,now=Date.now()){
 if(!/^\d{6}$/.test(code)) return null;
 const delta=totp(secret,'member').validate({token:code,window:1,timestamp:now});
 if(delta===null)return null;
 const step=Math.floor(now/30000)+delta;return lastStep===null||step>Number(lastStep)?step:null;
}
