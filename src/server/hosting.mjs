// Deployment-only checks. No delivery provider is called and no secret value is returned.
export function hostingOrigin(env=process.env){
 let u;try{u=new URL(env.APP_ORIGIN||'http://localhost:3000');}catch{throw Error('Invalid application origin');}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Application origin must contain only protocol, host and port');
 return u;
}
export function requireHostingStage(env=process.env){
 const origin=hostingOrigin(env),loopback=['localhost','127.0.0.1'].includes(origin.hostname);
 if(env.APP_STAGE==='staging'){
  if(env.PRODUCTION_APPROVED==='true'||(!loopback&&!(origin.protocol==='https:'&&origin.hostname.split('.')[0].includes('staging'))))throw Error('Invalid staging configuration');
 }else if(env.NODE_ENV==='production'&&(env.PRODUCTION_APPROVED!=='true'||origin.protocol!=='https:'))throw Error('Production approval and HTTPS required');
 return {origin,localTest:loopback&&env.APP_STAGE==='staging'};
}
export function requireRoleURL(value,role,{tls=true}={}){
 let u;try{u=new URL(value);}catch{throw Error('Missing or invalid database URL');}
 if(!['postgres:','postgresql:'].includes(u.protocol)||decodeURIComponent(u.username)!==role||!u.hostname||!u.pathname.slice(1)||u.hash)throw Error('Unexpected database login');
 if(tls){
  // Reject duplicate / extra SSL options or socket overrides. verify-full is mandatory on hosting.
  const allowed=new Set(['sslmode','sslrootcert','application_name','connect_timeout']);
  if(u.searchParams.getAll('sslmode').length!==1||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>!allowed.has(k)))throw Error('Database URL must use sslmode=verify-full');
 }
 return u;
}
// Query only metadata about the current connection. Must run with the actual service login.
export async function verifyHostingRole(query,role,{tls=true,schema=true}={}){
 const {rows:[r]}=await query(`SELECT current_user AS role,session_user AS login,
   rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication AS privileged,
   EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid) AS member_of,
   (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
   (SELECT nspowner=pg_roles.oid FROM pg_namespace WHERE nspname='portal') AS owns_portal,
   (SELECT datdba=pg_roles.oid FROM pg_database WHERE datname=current_database()) AS owns_database
   FROM pg_roles WHERE rolname=current_user`);
 if(!r||r.role!==role||r.login!==role||r.privileged||r.member_of||(tls&&!r.tls)||(role==='abyar_owner'?r.owns_database!==true:r.owns_database!==false))throw Error('Unexpected or overprivileged database login');
 if(schema){
  if(role==='abyar_owner'?r.owns_portal!==true:r.owns_portal!==false)throw Error('Unexpected schema ownership or absent migration');
  const {rows:[p]}=await query(`SELECT (to_regprocedure('portal.create_initial_director(text,text,text,text,date,text,text)') IS NOT NULL AND to_regprocedure('portal.notification_visible(uuid,text,uuid)') IS NOT NULL AND to_regclass('portal.portfolio_disclosures') IS NOT NULL AND to_regprocedure('portal.rotate_login_credentials(uuid,text,text)') IS NOT NULL AND to_regprocedure('portal.issue_initial_credentials(uuid,text,text)') IS NOT NULL AND to_regclass('portal.institutional_history') IS NOT NULL AND to_regprocedure('portal.progress_institutional_task(uuid,integer,text)') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='portal.login_flows'::regclass AND conname='login_flow_phone_proof_order' AND convalidated) AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='portal.login_flows'::regclass AND attname='phone_channel' AND NOT attisdropped)) AS migrated,
   has_schema_privilege(current_user,'portal','CREATE') AS can_create,
   EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='portal' AND c.relkind IN ('r','p','v','m') AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)) AS owns_tables`);
  if(!p?.migrated||(role!=='abyar_owner'&&(p.can_create||p.owns_tables)))throw Error('Missing schema migration or unsafe grants');
  if(role==='abyar_app'){
   const {rows:[a]}=await query(`SELECT has_table_privilege('portal.members','SELECT') AS members_read,
    has_table_privilege('portal.votes','INSERT') AS vote_insert,
    has_table_privilege('portal.portfolio_disclosures','SELECT') AND has_table_privilege('portal.portfolio_disclosures','INSERT') AS disclosure_access,
    has_table_privilege('portal.portfolio_disclosures','UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege('portal.portfolio_disclosures','UPDATE') OR has_table_privilege('portal.valuations','SELECT') OR has_table_privilege('portal.dividends','SELECT') AS disclosure_mutation,
    (SELECT relrowsecurity FROM pg_class WHERE oid='portal.portfolio_disclosures'::regclass) AS disclosure_rls,
    (SELECT count(*)=4 AND bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('portal.institutional_spaces'::regclass,'portal.institutional_items'::regclass,'portal.institutional_seats'::regclass,'portal.institutional_history'::regclass)) AS institution_rls,
    has_table_privilege('portal.institutional_history','INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege('portal.institutional_history','INSERT,UPDATE') OR has_table_privilege('portal.institutional_spaces','DELETE,TRUNCATE') OR has_table_privilege('portal.institutional_items','DELETE,TRUNCATE') OR has_table_privilege('portal.institutional_seats','DELETE,TRUNCATE') AS institution_mutation,
    has_table_privilege('portal.institutional_spaces','SELECT') AND has_table_privilege('portal.institutional_history','SELECT') AND has_function_privilege('portal.progress_institutional_task(uuid,integer,text)','EXECUTE') AS institution_access,
    (has_table_privilege('portal.votes','UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege('portal.votes','UPDATE')) AS vote_mutation,
    has_column_privilege('portal.members','phone','UPDATE') OR has_column_privilege('portal.members','email','UPDATE') OR has_column_privilege('portal.members','is_admin','UPDATE') OR has_column_privilege('portal.members','username','UPDATE') OR has_column_privilege('portal.members','password_hash','UPDATE') OR has_column_privilege('portal.members','password_temp_expires_at','UPDATE') AS identity_mutation`);
   if(!a?.members_read||!a.vote_insert||a.vote_mutation||a.identity_mutation||!a.disclosure_access||a.disclosure_mutation||!a.disclosure_rls||!a.institution_rls||a.institution_mutation||!a.institution_access)throw Error('Unexpected application grants');
  }
  if(role==='abyar_worker'){
   const {rows:[w]}=await query(`SELECT has_function_privilege('portal.run_maintenance()','EXECUTE') AS maintenance,
     EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='portal' AND c.relkind IN ('r','p','v','m') AND (has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) AS table_access`);
   if(!w?.maintenance||w.table_access)throw Error('Unexpected worker grants');
  }
 }
}
