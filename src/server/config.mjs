import {hostingOrigin,requireHostingStage} from './hosting.mjs';
import {configuredKeyring,distinctKeyrings} from './keyring.mjs';
// Staging lets an optimized build be tested without touching PRODUCTION_APPROVED. It bypasses no authentication step,
// is limited by host name, and the UI shows a permanent banner.
export function isStaging(env=process.env){
 if(env.APP_STAGE!=='staging'||env.PRODUCTION_APPROVED==='true')return false;
 let u;try{u=hostingOrigin(env);}catch{return false;}
 return ['localhost','127.0.0.1'].includes(u.hostname)||(u.protocol==='https:'&&u.hostname.split('.')[0].includes('staging'));
}
const int=(value,fallback,min,max)=>{if(value===undefined||value==='')return fallback;const n=Number(value);if(!Number.isInteger(n)||n<min||n>max)throw Error('invalid numeric configuration');return n;};
// Cloud storage is opt-in. No bucket, endpoint or provider is chosen by default.
export function filesConfig(env,totpKey=undefined){
 const backend=env.FILE_STORAGE_BACKEND||'local';
 const key=configuredKeyring(env,'FILE',{optional:true});
 if(!key&&!env.FILE_STORAGE_DIR&&!env.FILE_S3_BUCKET&&(!env.FILE_STORAGE_BACKEND||backend==='local'))return null;
 if(!key||!['local','s3','hybrid'].includes(backend)||!distinctKeyrings(totpKey,key))throw Error('file storage needs its own keyring and valid backend');
 if(backend!=='s3'&&!env.FILE_STORAGE_DIR)throw Error('local storage directory required');
 let s3=null;
 if(backend!=='local'){
  const bucket=env.FILE_S3_BUCKET,region=env.FILE_S3_REGION,prefix=env.FILE_S3_PREFIX||'abyar-private/';
  if(!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket||'')||!region||!/^([a-zA-Z0-9_-]+\/)+$/.test(prefix))throw Error('private bucket, region and valid prefix required');
  let endpoint;if(env.FILE_S3_ENDPOINT){const u=new URL(env.FILE_S3_ENDPOINT);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('HTTPS storage endpoint required');endpoint=u.href;}
  s3={bucket,region,prefix,endpoint,forcePathStyle:env.FILE_S3_PATH_STYLE==='true'};
 }
 return {backend,dir:env.FILE_STORAGE_DIR,key,s3,clamHost:env.CLAMAV_HOST||null,clamPort:int(env.CLAMAV_PORT,3310,1,65535)};
}
export function config(env=process.env) {
 const {origin}=requireHostingStage(env);
 const authMode=env.AUTH_MODE||'otp';
 if(!['otp','password'].includes(authMode))throw Error('Invalid AUTH_MODE');
 const channel=env.PHONE_CHANNEL || 'sms';
 if(!['sms','whatsapp'].includes(channel)||(channel==='whatsapp'&&env.WHATSAPP_APPROVED!=='true')) throw Error('invalid or unapproved PHONE_CHANNEL');
 const live=env.NODE_ENV==='production',staging=isStaging(env);
 if(env.APP_STAGE==='staging'&&!staging)throw Error('staging requires localhost or an https host whose first label contains "staging"');
 if(live && !staging && (env.PRODUCTION_APPROVED!=='true' || origin.protocol!=='https:')) throw Error('production approval and HTTPS required');
 const key=configuredKeyring(env,'TOTP');
 if(authMode==='otp'&&(!env.TWILIO_API_KEY || !env.TWILIO_API_SECRET || !env.TWILIO_PHONE_VERIFY_SERVICE_SID || !env.TWILIO_EMAIL_VERIFY_SERVICE_SID || env.TWILIO_PHONE_VERIFY_SERVICE_SID===env.TWILIO_EMAIL_VERIFY_SERVICE_SID)) throw Error('separate Verify services required');
 return {origin:origin.origin,staging,authMode,proxyHops:int(env.TRUSTED_PROXY_HOPS,0,0,5),smsDailyLimit:int(env.SMS_DAILY_LIMIT,200,1,100000),emailDailyLimit:int(env.EMAIL_DAILY_LIMIT,200,1,100000),files:filesConfig(env,key),secure:origin.protocol==='https:',channel,phoneChannels:env.WHATSAPP_APPROVED==='true'?['sms','whatsapp']:['sms'],key,apiKey:env.TWILIO_API_KEY,apiSecret:env.TWILIO_API_SECRET,phoneService:env.TWILIO_PHONE_VERIFY_SERVICE_SID,emailService:env.TWILIO_EMAIL_VERIFY_SERVICE_SID};
}
