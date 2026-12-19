import {grant} from './cloud.mjs';
import {uid} from './model.mjs';
export function validBridge(value,origin){const url=new URL(value);if(url.protocol!=='https:'||url.origin===origin||url.username||url.password||url.search||url.hash)throw Error('auth-config');return url;}
export function acceptBridgeEvent(ev,origin,win,state){return ev.origin===origin&&ev.source===win&&ev.data?.state===state&&ev.data?.type==='raff.oauth';}
export function authorize(urlValue){
 const url=validBridge(urlValue,location.origin), state=uid();url.hash=state;
 const win=window.open(url.href,`raff-auth-${state}`,'popup,width=480,height=660');if(!win)throw Error('popup-blocked');
 return new Promise((resolve,reject)=>{
  const close=(fn,value)=>{clearTimeout(timeout);clearInterval(poll);window.removeEventListener('message',receive);try{win.close();}catch{}fn(value);};
  const receive=ev=>{if(!acceptBridgeEvent(ev,url.origin,win,state))return;try{if(ev.data.error)throw Error('oauth-refused');close(resolve,grant(ev.data.result));}catch(e){close(reject,e);}};
  const timeout=setTimeout(()=>close(reject,Error('auth-timeout')),180000),poll=setInterval(()=>{if(win.closed)close(reject,Error('oauth-closed'));},800);window.addEventListener('message',receive);
 });
}
