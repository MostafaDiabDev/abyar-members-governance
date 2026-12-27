// Local synthetic preview: disposable database, fake OTP delivery, everything is destroyed on exit.
import {start} from './harness.mjs';
process.env.E2E_PORT||='3100';const s=await start(),limits=setInterval(()=>s.w.pg.query('DELETE FROM portal.auth_limits').catch(()=>{}),5000);
console.log(`\nSynthetic preview: ${s.url}\nAdministrator ${s.w.admin.phone}\nBoard member  ${s.w.board.phone}\nMember        ${s.w.member.phone}\nPhone code 111111, email code 222222. Ctrl+C to stop.\n`);
await new Promise(r=>{process.on('SIGINT',r);process.on('SIGTERM',r);});clearInterval(limits);await s.stop();
