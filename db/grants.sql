-- Run as migration owner after EVERY migration (idempotent). LOGIN role abyar_app must exist; abyar_worker is optional.
-- Keep credentials outside SQL files. No schema CREATE, DDL, BYPASSRLS or role ownership.
REVOKE ALL ON SCHEMA portal FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA portal FROM abyar_app;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA portal FROM PUBLIC;
DO $$ BEGIN EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC',current_database()); END $$;
GRANT USAGE ON SCHEMA portal TO abyar_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA portal TO abyar_app;
-- Reads are filtered by RLS (members/auth tables are server-only and filtered by the service layer).
GRANT SELECT ON portal.members,portal.login_flows,portal.sessions,portal.auth_limits,portal.totp_enrollments,portal.step_ups,
  portal.polls,portal.poll_options,portal.poll_documents,portal.eligible_voters,portal.votes,portal.voting_rules,portal.results,portal.result_certifications,
  portal.share_entries,portal.portfolio_disclosures,portal.documents,portal.document_versions,
  portal.meetings,portal.meeting_invites,portal.attendance,portal.agenda_items,portal.meeting_changes,portal.meeting_documents,
  portal.minutes,portal.minute_versions,portal.resolutions,portal.action_items,portal.news,portal.notifications,portal.notification_preferences,
  portal.identity_requests,portal.support_requests,portal.support_messages,portal.imports,portal.exports,portal.audit_events,portal.settings TO abyar_app;
-- Authentication state
GRANT INSERT,UPDATE,DELETE ON portal.login_flows,portal.sessions,portal.auth_limits,portal.totp_enrollments,portal.step_ups TO abyar_app;
GRANT UPDATE (totp_secret,totp_last_step,auth_version) ON portal.members TO abyar_app;
-- Member administration. phone, email and is_admin are intentionally NOT updatable by the web application.
GRANT INSERT (member_no,name,phone,email,is_board,joined_at) ON portal.members TO abyar_app;
GRANT UPDATE (member_no,name,status,is_board,joined_at) ON portal.members TO abyar_app;
GRANT INSERT ON portal.identity_requests TO abyar_app;
GRANT UPDATE (status,verify_sid,verify_attempts,verified_at) ON portal.identity_requests TO abyar_app;
-- Append-only
GRANT INSERT ON portal.audit_events,portal.votes,portal.share_entries,portal.portfolio_disclosures,portal.voting_rules,portal.result_certifications,portal.support_messages,portal.exports,
  portal.minutes,portal.minute_versions,portal.meeting_documents TO abyar_app;
-- Drafts. Status, publication and electorate columns are reachable only through definer functions.
GRANT INSERT (title,description,kind,audience,opens_at,closes_at,rule_id,minute_version_id,created_by) ON portal.polls TO abyar_app;
GRANT UPDATE (title,description,audience,opens_at,closes_at,rule_id) ON portal.polls TO abyar_app;
GRANT INSERT,DELETE ON portal.poll_options,portal.poll_documents,portal.agenda_items TO abyar_app;
GRANT INSERT (title,kind,audience,description,starts_at,ends_at,location,online_url,created_by) ON portal.meetings TO abyar_app;
GRANT UPDATE (title,description,starts_at,ends_at,location,online_url) ON portal.meetings TO abyar_app;
GRANT UPDATE (response,response_at) ON portal.meeting_invites TO abyar_app;
GRANT INSERT ON portal.attendance TO abyar_app; GRANT UPDATE (present,marked_by,marked_at) ON portal.attendance TO abyar_app;
GRANT INSERT ON portal.documents,portal.document_versions,portal.resolutions,portal.action_items,portal.news,portal.notifications,portal.support_requests,portal.imports,portal.settings TO abyar_app;
GRANT UPDATE (status) ON portal.documents,portal.support_requests TO abyar_app;
GRANT UPDATE (scan_status,published_at) ON portal.document_versions TO abyar_app;
GRANT UPDATE (status,published_at) ON portal.resolutions TO abyar_app;
GRANT UPDATE (status,updated_at) ON portal.action_items TO abyar_app;
GRANT UPDATE (title,body,audience,published_at,archived_at) ON portal.news TO abyar_app;
GRANT UPDATE (read_at) ON portal.notifications TO abyar_app;
GRANT INSERT,UPDATE ON portal.notification_preferences TO abyar_app;
GRANT UPDATE (status,payload,committed_at) ON portal.imports TO abyar_app;
GRANT UPDATE (value,updated_by) ON portal.settings TO abyar_app;
-- Policy helpers and official transitions
GRANT EXECUTE ON FUNCTION portal.actor_id(),portal.actor_admin(),portal.actor_board(),portal.audience_allowed(text),portal.is_runtime(),portal.setting_enabled(text),
  portal.publish_poll(uuid),portal.cancel_poll(uuid,text),portal.close_due_polls(),portal.poll_turnout(uuid),portal.minute_version_state(uuid),
  portal.schedule_meeting(uuid),portal.reschedule_meeting(uuid,timestamptz,timestamptz,text,text,text),portal.cancel_meeting(uuid,text),portal.finalize_meeting(uuid),
  portal.decide_identity_request(uuid,boolean,text),portal.action_audience_allowed(uuid,uuid,uuid),portal.notification_visible(uuid,text,uuid) TO abyar_app;
-- Background worker: no table access at all.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='abyar_worker') THEN
  REVOKE ALL ON ALL TABLES IN SCHEMA portal FROM abyar_worker;
  GRANT USAGE ON SCHEMA portal TO abyar_worker;
  GRANT EXECUTE ON FUNCTION portal.run_maintenance(),portal.claim_deliveries(integer),portal.finish_delivery(uuid,boolean) TO abyar_worker;
 END IF;
END $$;

-- Phase 2 workspace: RLS remains authoritative; board may progress only its own task through the narrow function.
GRANT SELECT ON portal.institutional_spaces,portal.institutional_items,portal.institutional_seats,portal.institutional_history TO abyar_app;
GRANT INSERT (kind,title,description,audience,status,starts_on,due_on,progress,owner_id,budget_sar,cost_sar,revenue_sar,reference,created_by) ON portal.institutional_spaces TO abyar_app;
GRANT UPDATE (title,description,audience,status,starts_on,due_on,progress,owner_id,budget_sar,cost_sar,revenue_sar,reference) ON portal.institutional_spaces TO abyar_app;
GRANT INSERT (space_id,kind,title,description,audience,status,due_on,assignee_id,severity,contract_amount,metric_target,metric_actual,metric_unit,document_version_id,reference,created_by) ON portal.institutional_items TO abyar_app;
GRANT UPDATE (title,description,audience,status,due_on,assignee_id,severity,contract_amount,metric_target,metric_actual,metric_unit,document_version_id,reference) ON portal.institutional_items TO abyar_app;
GRANT INSERT (space_id,member_id,responsibility,active,created_by) ON portal.institutional_seats TO abyar_app;
GRANT UPDATE (responsibility,active) ON portal.institutional_seats TO abyar_app;
GRANT EXECUTE ON FUNCTION portal.progress_institutional_task(uuid,integer,text) TO abyar_app;

-- Password credentials may be initialized on a new member, but never directly updated by runtime.
GRANT INSERT (username,password_hash,password_temp_expires_at) ON portal.members TO abyar_app;
GRANT EXECUTE ON FUNCTION portal.issue_initial_credentials(uuid,text,text),portal.rotate_login_credentials(uuid,text,text) TO abyar_app;

-- Technical onboarding is narrow and separate from corporate administration.
GRANT EXECUTE ON FUNCTION portal.create_initial_director(text,text,text,text,date,text,text),portal.technical_change_email(text) TO abyar_app;
