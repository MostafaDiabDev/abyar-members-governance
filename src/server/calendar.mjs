// Manual, privacy-minimized event snapshot. No invitations, calendar accounts or network requests.
import {AppError} from './errors.mjs';
import {need,one,audit} from './modules/common.mjs';
import {shape,v} from './validate.mjs';
const stamp=date=>new Date(date).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
export function meetingCalendar(event,now=new Date()){
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ABYAR//Private meeting reminder//EN','CALSCALE:GREGORIAN',
  'BEGIN:VEVENT','UID:'+event.id+'@abyar.invalid','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(event.starts_at),'DTEND:'+stamp(event.ends_at),
  'SEQUENCE:'+event.sequence,'SUMMARY:اجتماع أبيار','CLASS:PRIVATE','STATUS:CONFIRMED','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
export async function exportMeetingCalendar(c,member,id){
 if(!(await one(c,"SELECT setting_enabled('policy.calendar_export') AS enabled")).enabled)throw new AppError('policy_disabled',403);
 const event=await need(c,`SELECT m.id,m.starts_at,m.ends_at,(SELECT count(*)::int FROM meeting_changes x WHERE x.meeting_id=m.id) AS sequence
 FROM meetings m JOIN meeting_invites i ON i.meeting_id=m.id AND i.member_id=$2
 WHERE m.id=$1 AND m.status='scheduled' AND m.starts_at>now()`,[shape({id:v.id})({id}).id,member.id]);
 await audit(c,member,'calendar.exported','meeting',event.id);
 return {csv:meetingCalendar(event),filename:'abyar-meeting.ics',contentType:'text/calendar; charset=utf-8'};
}
