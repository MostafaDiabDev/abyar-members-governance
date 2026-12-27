export const canSeeAudience=(member,audience)=>member?.status==='active'&&(audience==='all'||(audience==='board'&&member.is_board===true));
export const canAdmin=member=>member?.status==='active'&&member.is_admin===true&&member.is_board===true;
export const canSeeHolding=(member,ownerId)=>member?.status==='active'&&(member.id===ownerId||canAdmin(member));
export function officialResult({eligible,yes,no,abstain,quorumNumerator,quorumDenominator,abstentionCountsForQuorum}){
 const values=[eligible,yes,no,abstain,quorumNumerator,quorumDenominator];
 if(!values.every(Number.isSafeInteger)||values.some(x=>x<0)||eligible<1||quorumNumerator<1||quorumDenominator<quorumNumerator||yes+no+abstain>eligible||typeof abstentionCountsForQuorum!=='boolean')throw Error('invalid tally or unapproved rule');
 const required=Number((BigInt(eligible)*BigInt(quorumNumerator)+BigInt(quorumDenominator)-1n)/BigInt(quorumDenominator));
 const participation=yes+no+(abstentionCountsForQuorum?abstain:0);
 return {eligible,yes,no,abstain,required,participation,outcome:participation<required?'no_quorum':yes>no?'approved':'not_approved'};
}
