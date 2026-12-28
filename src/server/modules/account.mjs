import {shape,v} from '../validate.mjs';
import {audit,change} from './common.mjs';
export const account={
 'sessions.revoke':{role:'member',input:shape({id:v.id}),async run(c,{member,input}){await change(c,'UPDATE sessions SET revoked_at=now() WHERE public_id=$1 AND member_id=$2 AND revoked_at IS NULL RETURNING public_id',[input.id,member.id]);await audit(c,member,'session.revoked','session',input.id);}},
 'sessions.revoke_others':{role:'member',input:shape({}),async run(c,{member,m}){await c.query('UPDATE sessions SET revoked_at=now() WHERE member_id=$1 AND token_hash<>$2 AND revoked_at IS NULL',[member.id,m.token_hash]);await audit(c,member,'session.others_revoked','session',null);}},
 'notifications.read':{role:'member',input:shape({id:v.opt(v.id)}),async run(c,{member,input}){await c.query('UPDATE notifications SET read_at=now() WHERE member_id=$1 AND read_at IS NULL AND ($2::uuid IS NULL OR id=$2)',[member.id,input.id]);}},
 'notifications.preferences':{role:'member',input:shape({emailEnabled:v.bool}),async run(c,{member,input}){await c.query('INSERT INTO notification_preferences(member_id,email_enabled) VALUES($1,$2) ON CONFLICT(member_id) DO UPDATE SET email_enabled=excluded.email_enabled',[member.id,input.emailEnabled]);}},
 // Undecided policies stay off until the administrator records who approved them and where.
 'settings.set':{role:'admin',fresh:true,input:shape({key:v.oneOf(['policy.result_disclosure','policy.identity_recovery','notifications.email','policy.portfolio_disclosure','policy.calendar_export','policy.institutional_workspace']),enabled:v.bool,reference:v.text(3,300)}),async run(c,{member,input:i}){
  const value=JSON.stringify({enabled:i.enabled,reference:i.reference});
  await c.query('INSERT INTO settings(key,value,updated_by) VALUES($1,$2,$3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by',[i.key,value,member.id]);await audit(c,member,'setting.changed','setting',i.key,{enabled:i.enabled,reference:i.reference});
 }}
};
