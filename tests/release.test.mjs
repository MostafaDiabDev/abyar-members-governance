import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkEvidence,requiredEvidence,optionalEvidence,passwordEvidence} from '../scripts/release-check.mjs';
test('production evidence checklist blocks missing records, wrong revision and unresolved required evidence',()=>{
 const version='0.6.0',example=JSON.parse(readFileSync(new URL('../deploy/release-evidence.example.json',import.meta.url),'utf8'));
 assert.equal(checkEvidence(example,version).length,1+requiredEvidence.length+optionalEvidence.length);
 const evidence=Object.fromEntries([...requiredEvidence,...optionalEvidence].map(k=>[k,{status:'passed',reference:'SYNTHETIC-TEST-NOT-APPROVAL'}]));
 const manifest={version,revision:'a'.repeat(40),evidence};
 assert.deepEqual(checkEvidence(manifest,version),[]);
 evidence.approved_sms_delivery.status='not_applicable';assert(checkEvidence(manifest,version).includes('approved_sms_delivery'));
 evidence.approved_sms_delivery.status='passed';evidence.approved_sms_delivery.reference='TODO';assert(checkEvidence(manifest,version).includes('approved_sms_delivery'));
 evidence.approved_sms_delivery.reference='synthetic';
 evidence.smtp_notifications.status='not_applicable';assert.deepEqual(checkEvidence(manifest,version),[]);
 assert(checkEvidence(manifest,'different').includes('version'));
 assert(checkEvidence({...manifest,revision:'invalid'},version).includes('revision'));
});

test('password-mode production evidence requires explicit risk acceptance, password checks and referenced OTP deferral; cannot be reused in OTP mode',()=>{
 const version='0.6.0',evidence=Object.fromEntries([...requiredEvidence,...optionalEvidence,...passwordEvidence].map(k=>[k,{status:'passed',reference:'SYNTHETIC-TEST-ONLY'}]));
 const m={version,revision:'a'.repeat(40),auth_mode:'password',evidence};
 assert(checkEvidence(m,version,'password').includes('approved_sms_delivery'));
 for(const key of ['approved_sms_delivery','approved_email_otp_delivery'])evidence[key].status='not_applicable';
 assert.deepEqual(checkEvidence(m,version,'password'),[]);
 assert(checkEvidence(m,version).includes('auth_mode'));
 evidence.temporary_mode_risk_acceptance.status='pending';assert(checkEvidence(m,version,'password').includes('temporary_mode_risk_acceptance'));
});
