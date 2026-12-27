import {NextResponse} from 'next/server';
// Per-request CSP nonce. This is not an authorization layer: every page and API checks the session itself.
export function proxy(request){
 const nonce=Buffer.from(crypto.randomUUID()).toString('base64'),dev=process.env.NODE_ENV==='development',https=(process.env.APP_ORIGIN||'').startsWith('https:');
 const csp=`default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev?" 'unsafe-eval'":''}; style-src 'self' ${dev?"'unsafe-inline'":`'nonce-${nonce}'`}; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'${https?'; upgrade-insecure-requests':''}`;
 const headers=new Headers(request.headers);headers.set('x-nonce',nonce);headers.set('Content-Security-Policy',csp);
 const res=NextResponse.next({request:{headers}});res.headers.set('Content-Security-Policy',csp);
 if(https)res.headers.set('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 return res;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico|api/).*)']};
