const base=[
 {key:'X-Content-Type-Options',value:'nosniff'},{key:'X-Frame-Options',value:'DENY'},{key:'Referrer-Policy',value:'no-referrer'},
 {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},{key:'Cross-Origin-Opener-Policy',value:'same-origin'},{key:'Cross-Origin-Resource-Policy',value:'same-origin'}
];
export default {
 poweredByHeader:false,output:process.env.BUILD_STANDALONE==='1'?'standalone':undefined,
 async headers(){return [{source:'/:path*',headers:base},{source:'/((?!_next/static).*)',headers:[{key:'Cache-Control',value:'private, no-store'}]}];}
};
