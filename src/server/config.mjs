// Staging lets an optimized build be tested without touching PRODUCTION_APPROVED. It bypasses no authentication step,
// is limited by host name, and the UI shows a permanent banner.
export function isStaging(env=process.env){
 if(env.APP_STAGE!=='staging'||env.PRODUCTION_APPROVED==='true')return false;
 let u;try{u=new URL(env.APP_ORIGIN||'http://localhost:3000');}catch{return false;}
 return ['localhost','127.0.0.1'].includes(u.hostname)||(u.protocol==='https:'&&u.hostname.split('.')[0].includes('staging'));
}
const int=(value,fallback,min,max)=>{if(value===undefined||value==='')return fallback;const n=Number(value);if(!Number.isInteger(n)||n<min||n>max)throw Error('invalid numeric configuration');return n;};
function filesConfig(env){
 if(!env.FILE_STORAGE_DIR&&!env.FILE_ENCRYPTION_KEY)return null; // uploads stay unavailable, nothing is faked
 const key=Buffer.from(env.FILE_ENCRYPTION_KEY||'','base64');
 if(!env.FILE_STORAGE_DIR||key.length!==32||env.FILE_ENCRYPTION_KEY===env.TOTP_ENCRYPTION_KEY)throw Error('file storage needs a directory and its own 32-byte key');
 return {dir:env.FILE_STORAGE_DIR,key,clamHost:env.CLAMAV_HOST||null,clamPort:int(env.CLAMAV_PORT,3310,1,65535)};
}
export function config(env=process.env) {
 const origin=new URL(env.APP_ORIGIN || 'http://localhost:3000');
 const channel=env.PHONE_CHANNEL || 'sms';
 if(!['sms','whatsapp'].includes(channel)) throw Error('invalid PHONE_CHANNEL');
 const live=env.NODE_ENV==='production',staging=isStaging(env);
 if(env.APP_STAGE==='staging'&&!staging)throw Error('staging requires localhost or an https host whose first label contains "staging"');
 if(live && !staging && (env.PRODUCTION_APPROVED!=='true' || origin.protocol!=='https:')) throw Error('production approval and HTTPS required');
 const key=Buffer.from(env.TOTP_ENCRYPTION_KEY||'','base64');
 if(key.length!==32) throw Error('TOTP encryption key must be 32 bytes');
 if(!env.TWILIO_API_KEY || !env.TWILIO_API_SECRET || !env.TWILIO_PHONE_VERIFY_SERVICE_SID || !env.TWILIO_EMAIL_VERIFY_SERVICE_SID || env.TWILIO_PHONE_VERIFY_SERVICE_SID===env.TWILIO_EMAIL_VERIFY_SERVICE_SID) throw Error('separate Verify services required');
 return {origin:origin.origin,staging,proxyHops:int(env.TRUSTED_PROXY_HOPS,0,0,5),smsDailyLimit:int(env.SMS_DAILY_LIMIT,200,1,100000),files:filesConfig(env),secure:origin.protocol==='https:',channel,key,apiKey:env.TWILIO_API_KEY,apiSecret:env.TWILIO_API_SECRET,phoneService:env.TWILIO_PHONE_VERIFY_SERVICE_SID,emailService:env.TWILIO_EMAIL_VERIFY_SERVICE_SID};
}
