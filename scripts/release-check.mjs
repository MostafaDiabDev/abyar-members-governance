// Read-only completeness checker. Never writes approval flags, deploys, or verifies authenticity of evidence.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export const requiredEvidence=[
 'governance_quorum_and_rules','legal_privacy_residency_retention','identity_recovery_and_admin_factor',
 'hosting_dns_and_tls','approved_sms_delivery','approved_email_otp_delivery','authenticator_real_devices',
 'document_scanner_real','storage_and_key_recovery','offhost_backup_and_timed_restore',
 'monitoring_incident_owner_and_schedule','target_load_and_accessibility','independent_security_findings_closed',
 'client_uat_and_brand','optional_policy_decisions','written_release_authorization'
];
export const passwordEvidence=['temporary_password_authentication','temporary_mode_risk_acceptance'];
export const optionalEvidence=['smtp_notifications','whatsapp_channel','cloud_object_storage','external_calendar_sync'];
const ref=r=>typeof r==='string'&&r.trim().length>=3&&r.length<=300&&!/^(?:todo|tbd|pending|none|example|placeholder)$/i.test(r.trim());
export function checkEvidence(manifest,version,expectedMode='otp'){
 if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))return ['manifest'];
 const missing=[];
 if(!['otp','password'].includes(expectedMode)||(manifest.auth_mode||'otp')!==expectedMode)missing.push('auth_mode');
 if(manifest.version!==version)missing.push('version');
 if(!/^[0-9a-f]{40}$/.test(manifest.revision||''))missing.push('revision');
 for(const key of requiredEvidence){const item=manifest.evidence?.[key];const deferred=expectedMode==='password'&&['approved_sms_delivery','approved_email_otp_delivery'].includes(key);if(!(deferred?item?.status==='not_applicable':item?.status==='passed')||!ref(item.reference))missing.push(key);}
 if(expectedMode==='password')for(const key of passwordEvidence){const item=manifest.evidence?.[key];if(item?.status!=='passed'||!ref(item.reference))missing.push(key);}
 for(const key of optionalEvidence){const item=manifest.evidence?.[key];if(!['passed','not_applicable'].includes(item?.status)||!ref(item.reference))missing.push(key);}
 return missing;
}
async function main(){
 const file=process.argv[2];if(!file)throw Error('Provide the private evidence JSON path');
 const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 const missing=checkEvidence(JSON.parse(await readFile(file,'utf8')),version,process.argv[3]||'otp');
 if(missing.length){console.error('Release remains BLOCKED. Missing or incomplete evidence:');for(const key of missing)console.error('- '+key);process.exitCode=1;}
 else console.log('Evidence checklist is structurally complete. Verify signed records, revision and approval independently. No production flag was changed.');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)main().catch(()=>{console.error('Cannot read release evidence. No approval or deployment attempted.');process.exitCode=1;});
