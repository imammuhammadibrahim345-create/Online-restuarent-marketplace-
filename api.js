const BASE=import.meta.env.VITE_API_URL||'http://localhost:4000/api';
export function token(){return localStorage.getItem('orm_token')}
export async function api(path,options={}){
 const headers={'Content-Type':'application/json',...(options.headers||{})};
 if(token())headers.Authorization=`Bearer ${token()}`;
 const r=await fetch(`${BASE}${path}`,{...options,headers});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(data.error||'Request failed');
 return data;
}
