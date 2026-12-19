import {appOrigin,clientId} from './config.mjs';
const state=location.hash.slice(1),live=document.querySelector('#state'),button=document.querySelector('button');
let ready=false;
try{const u=new URL(appOrigin);ready=u.protocol==='https:'&&u.origin===appOrigin&&u.origin!==location.origin&&/^[A-Za-z0-9_.-]+\.apps\.googleusercontent\.com$/.test(clientId)&&/^[0-9a-f-]{36}$/.test(state)&&!!window.opener;}catch{}
function result(payload){window.opener?.postMessage({type:'raff.oauth',state,...payload},appOrigin);}
if(!ready)live.textContent='الربط مش متجهّز، أو الصفحة اتفتحت من غير التطبيق.';
else{
 const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
 script.onerror=()=>{live.textContent='تعذّر فتح Google.';};
 script.onload=()=>{
  const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:'openid email https://www.googleapis.com/auth/drive.appdata',include_granted_scopes:false,callback:r=>{if(r.error){result({error:true});return;}const {access_token,expires_in,scope,token_type}=r;result({result:{access_token,expires_in,scope,token_type}});},error_callback:()=>result({error:true})});
  live.textContent='جاهز لاختيار الحساب.';button.disabled=false;button.onclick=()=>{button.disabled=true;live.textContent='مستني موافقة الحساب…';client.requestAccessToken({prompt:'select_account'});};
 };document.head.append(script);
}
