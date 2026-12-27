import Security from '../../../src/ui/security.jsx';
import {portalSession} from '../../../src/server/portal.mjs';
export default async function Page(){const {member}=await portalSession();return <><h1>أمان الحساب</h1><Security enabled={member.totpEnabled}/></>}
