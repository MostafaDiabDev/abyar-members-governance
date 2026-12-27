// One maintenance cycle: time-based closing, reminders, retention, and (only with an approved transport) the email outbox.
// Message text is deliberately generic: no vote, share or meeting content leaves the portal.
export async function runCycle({query,transport=null,origin,log=()=>{}}){
 const {rows:[r]}=await query('SELECT portal.run_maintenance() AS report');log('worker.maintenance',r.report);
 let sent=0,failed=0;
 if(transport){
  const {rows:jobs}=await query('SELECT id,address FROM portal.claim_deliveries(20)');
  for(const j of jobs){let ok=false;try{ok=await transport.send({to:j.address,subject:'إشعار جديد في منصة أبيار',text:'لديك إشعار جديد. سجّل الدخول للاطلاع عليه: '+origin,idempotencyKey:j.id})===true;}catch{}
   await query('SELECT portal.finish_delivery($1,$2)',[j.id,ok]);if(ok)sent++;else failed++;}
  if(jobs.length)log('worker.deliveries',{sent,failed});
 }
 return {...r.report,sent,failed};
}
