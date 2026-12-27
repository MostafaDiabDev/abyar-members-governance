export function config(env=process.env) {
 const origin=new URL(env.APP_ORIGIN || 'http://localhost:3000');
 const channel=env.PHONE_CHANNEL || 'sms';
 if(!['sms','whatsapp'].includes(channel)) throw Error('invalid PHONE_CHANNEL');
 const live=env.NODE_ENV==='production';
 if(live && (env.PRODUCTION_APPROVED!=='true' || origin.protocol!=='https:')) throw Error('production approval and HTTPS required');
 const key=Buffer.from(env.TOTP_ENCRYPTION_KEY||'','base64');
 if(key.length!==32) throw Error('TOTP encryption key must be 32 bytes');
 if(!env.TWILIO_API_KEY || !env.TWILIO_API_SECRET || !env.TWILIO_PHONE_VERIFY_SERVICE_SID || !env.TWILIO_EMAIL_VERIFY_SERVICE_SID || env.TWILIO_PHONE_VERIFY_SERVICE_SID===env.TWILIO_EMAIL_VERIFY_SERVICE_SID) throw Error('separate Verify services required');
 return {origin:origin.origin,secure:origin.protocol==='https:',channel,key,apiKey:env.TWILIO_API_KEY,apiSecret:env.TWILIO_API_SECRET,phoneService:env.TWILIO_PHONE_VERIFY_SERVICE_SID,emailService:env.TWILIO_EMAIL_VERIFY_SERVICE_SID};
}
