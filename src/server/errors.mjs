import {messages} from '../domain/messages.mjs';
export class AppError extends Error{
 constructor(code,status=409,extra={}){super(code);this.code=code;this.status=status;this.extra=extra;}
}
const constraint={members_username_key:'duplicate_username',portfolio_disclosures_supersedes_id_key:'already_corrected',portfolio_disclosures_root:'conflict',members_phone_key:'duplicate_phone',members_email_key:'duplicate_email',members_member_no_key:'duplicate_member_no',one_open_identity_request:'request_already_open',
 share_entries_corrects_id_key:'already_corrected',resolutions_reference_key:'duplicate_reference',resolutions_poll_id_key:'resolution_exists',result_certifications_pkey:'already_certified',
 board_meeting_audience:'audience_mismatch',assembly_audience:'audience_mismatch',meetings_check:'invalid_dates',polls_check:'invalid_dates',published_version_clean:'document_not_ready',
 share_entries_nonzero:'empty_entry',share_entries_contribution_positive:'negative_contribution',minutes_meeting_id_key:'minutes_exist'};
// Database rules raise stable codes; anything unknown becomes a generic failure and is only logged.
export function toAppError(e){
 if(e instanceof AppError)return e;
 if(constraint[e?.constraint])return new AppError(constraint[e.constraint]);
 if(messages[e?.message]&&['23514','42501','23505'].includes(e.code))return new AppError(e.message,e.code==='42501'?403:409);
 if(e?.code==='42501')return new AppError('forbidden',403);
 if(['23514','23505','23503','P0001','22P02','22003'].includes(e?.code))return new AppError('conflict');
 return null;
}
export const publicError=e=>({error:messages[e.code]||messages.conflict,code:e.code,...(e.extra?.fields?{fields:e.extra.fields}:{})});
