-- Run as migration owner after creating LOGIN role abyar_app independently.
-- Keep credentials outside SQL files. No schema CREATE, DDL, BYPASSRLS or role ownership.
REVOKE ALL ON SCHEMA portal FROM PUBLIC;
GRANT USAGE ON SCHEMA portal TO abyar_app;
GRANT SELECT ON portal.members,portal.login_flows,portal.sessions,portal.auth_limits,portal.totp_enrollments,
  portal.polls,portal.poll_options,portal.eligible_voters,portal.votes,portal.share_entries,portal.dividends,
  portal.results,portal.documents,portal.document_versions,portal.meetings,portal.meeting_invites,portal.attendance,
  portal.agenda_items,portal.minutes,portal.minute_versions,portal.resolutions,portal.news,portal.notifications TO abyar_app;
GRANT INSERT, UPDATE, DELETE ON portal.login_flows,portal.sessions,portal.auth_limits,portal.totp_enrollments TO abyar_app;
GRANT UPDATE (totp_secret,totp_last_step,auth_version) ON portal.members TO abyar_app;
GRANT INSERT ON portal.audit_events,portal.votes TO abyar_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA portal TO abyar_app;
-- New modules receive narrowly scoped privileges with their migration and tests.
