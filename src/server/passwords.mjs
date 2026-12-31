import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt),options={N:32768,r:8,p:3,maxmem:64*1024*1024};
const dummySalt=Buffer.alloc(16),dummyDigest=Buffer.alloc(64);
const format=/^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{128})$/;
export const normalizeUsername=input=>{
 if(typeof input!=='string')return null;
 const s=input.trim().toLowerCase();return /^[a-z0-9][a-z0-9_.-]{2,39}$/.test(s)?s:null;
};
export const readablePassword=p=>typeof p==='string'&&p.length>0&&p.length<=256&&Buffer.byteLength(p,'utf8')<=512;
export function validPassword(p,username=''){
 return readablePassword(p)&&[...p].length>=15&&[...p].length<=128&&!/[\u0000-\u001f\u007f]/u.test(p)&&p.trim().length>0&&
 (!username||!p.toLowerCase().includes(username.toLowerCase()))&&!/^(.)\1+$/u.test(p);
}
export async function hashPassword(p){
 if(!validPassword(p))throw Error('Invalid password');
 const salt=randomBytes(16),key=await derive(p,salt,64,options);
 return 'scrypt-v1:'+salt.toString('hex')+':'+key.toString('hex');
}
export async function verifyPassword(p,stored){
 if(!readablePassword(p))return false;
 const match=typeof stored==='string'&&format.exec(stored);
 const expected=match?Buffer.from(match[2],'hex'):dummyDigest;
 const key=await derive(p,match?Buffer.from(match[1],'hex'):dummySalt,64,options);
 return timingSafeEqual(key,expected)&&!!match;
}
