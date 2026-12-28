// Heartbeat contains only a timestamp. A failing/blocked maintenance worker becomes unhealthy.
import {readFile} from 'node:fs/promises';
try{
 const value=Number(await readFile(process.env.WORKER_HEARTBEAT_FILE||'/tmp/abyar-worker-heartbeat','utf8'));
 if(!Number.isSafeInteger(value)||value>Date.now()+3000||Date.now()-value>600000)throw Error('stale');
}catch{process.exitCode=1;}
