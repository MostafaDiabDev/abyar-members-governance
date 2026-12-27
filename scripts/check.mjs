import {readFile,readdir} from 'node:fs/promises';
const required=['README.md','AGENTS.md','docs/PRODUCT.md','docs/ARCHITECTURE.md','docs/SECURITY.md','docs/DECISIONS.md','docs/ROADMAP.md','docs/API.md','docs/TESTING.md','docs/OPERATIONS.md','package-lock.json','docs/AUTHORIZATION.md','docs/DEPLOYMENT.md','docs/HANDOFF.md','CHANGELOG.md','db/migrations/001_foundation.sql','db/migrations/002_governance_operations.sql','db/grants.sql','.env.example'];
for(const file of required)if(!(await readFile(new URL('../'+file,import.meta.url),'utf8')).trim())throw Error('Missing content: '+file);
const root=await readdir(new URL('../',import.meta.url));
if(root.some(x=>x.startsWith('.env')&&!['.env.example','.env.local'].includes(x)))console.warn('Review local env files; never commit secrets.');
console.log('Repository structure verified.');
