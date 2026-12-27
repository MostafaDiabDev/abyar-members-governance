'use client';
export default function Logout(){return <button className="secondary" onClick={async()=>{try{const r=await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error();location.replace('/login');}catch{alert('تعذر تسجيل الخروج، يرجى المحاولة مجدداً.');}}}>تسجيل الخروج</button>}
