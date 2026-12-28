-- Re-evaluate notice audiences at read/delivery time, not just when the notice was created.
SET LOCAL search_path=portal,pg_catalog;
CREATE FUNCTION notification_eligible(who uuid,stype text,sid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 SELECT coalesce((SELECT m.status='active' AND CASE stype
 WHEN 'poll' THEN EXISTS(SELECT 1 FROM polls p WHERE p.id=sid AND (p.audience='all' OR m.is_board))
 WHEN 'meeting' THEN EXISTS(SELECT 1 FROM meetings g JOIN meeting_invites i ON i.meeting_id=g.id
   WHERE g.id=sid AND i.member_id=m.id AND (g.audience='all' OR m.is_board))
 WHEN 'news' THEN EXISTS(SELECT 1 FROM news n WHERE n.id=sid AND (n.audience='all' OR m.is_board))
 WHEN 'document' THEN EXISTS(SELECT 1 FROM documents d WHERE d.id=sid AND
   (d.scope='all' OR (d.scope='board' AND m.is_board) OR (d.scope='private' AND d.owner_id=m.id)))
 WHEN 'resolution' THEN EXISTS(SELECT 1 FROM resolutions r JOIN polls p ON p.id=r.poll_id
   WHERE r.id=sid AND (p.audience='all' OR m.is_board))
 WHEN 'action' THEN EXISTS(SELECT 1 FROM action_items a LEFT JOIN resolutions r ON r.id=a.resolution_id
   LEFT JOIN polls p ON p.id=r.poll_id LEFT JOIN meetings g ON g.id=a.meeting_id
   WHERE a.id=sid AND a.assignee_id=m.id AND (coalesce(p.audience,g.audience)='all' OR
   (coalesce(p.audience,g.audience)='board' AND m.is_board)))
 WHEN 'member' THEN m.is_board AND EXISTS(SELECT 1 FROM members s WHERE s.id=sid)
 WHEN 'ledger' THEN EXISTS(SELECT 1 FROM share_entries e WHERE e.id=sid AND e.member_id=m.id)
 WHEN 'support' THEN EXISTS(SELECT 1 FROM support_requests s WHERE s.id=sid AND (s.member_id=m.id OR m.is_admin))
 WHEN 'identity' THEN EXISTS(SELECT 1 FROM identity_requests i WHERE i.id=sid AND
   (i.subject_id=m.id OR i.requested_by=m.id OR m.is_board))
 ELSE false END FROM members m WHERE m.id=who),false)
$$;
CREATE FUNCTION notification_visible(who uuid,stype text,sid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 SELECT who=actor_id() AND notification_eligible(who,stype,sid)
$$;
DROP POLICY notification_read ON notifications;
DROP POLICY notification_mark ON notifications;
CREATE POLICY notification_read ON notifications FOR SELECT USING(notification_visible(member_id,source_type,source_id));
CREATE POLICY notification_mark ON notifications FOR UPDATE USING(notification_visible(member_id,source_type,source_id))
 WITH CHECK(notification_visible(member_id,source_type,source_id));
CREATE OR REPLACE FUNCTION claim_deliveries(max_jobs integer) RETURNS TABLE(id uuid,address text)
LANGUAGE sql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 WITH due AS (SELECT j.id FROM delivery_jobs j JOIN notifications n ON n.id=j.notification_id
   WHERE setting_enabled('notifications.email') AND j.channel='email' AND j.attempts<5 AND
   ((j.status='pending' AND j.next_attempt_at<=now()) OR (j.status='processing' AND j.claimed_at<now()-interval '10 minutes'))
   AND (notification_eligible(n.member_id,n.source_type,n.source_id) OR
   -- An explicitly recorded old-contact security alert remains deliverable even after suspension.
   (j.address_override IS NOT NULL AND n.source_type='identity' AND EXISTS(
     SELECT 1 FROM identity_requests i WHERE i.id=n.source_id AND i.subject_id=n.member_id)))
   ORDER BY j.next_attempt_at LIMIT least(max_jobs,50) FOR UPDATE OF j SKIP LOCKED)
 UPDATE delivery_jobs j SET status='processing',claimed_at=now(),attempts=j.attempts+1 FROM due,notifications n,members m
  WHERE j.id=due.id AND n.id=j.notification_id AND m.id=n.member_id RETURNING j.id,coalesce(j.address_override,m.email)
$$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA portal FROM PUBLIC;
