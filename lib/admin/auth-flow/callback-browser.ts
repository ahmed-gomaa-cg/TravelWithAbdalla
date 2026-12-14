export type CallbackBrowserOptions = {
  endpoint?: string;
  errorPath?: string;
  previewPath?: string;
};

/**
 * This source must stay literal. Cloudflare's esbuild pass may rewrite executable
 * functions with closure helpers, so serializing Function#toString is not safe here.
 */
const CALLBACK_BROWSER_RUNTIME = String.raw`(function(options){
"use strict";
var allowedHash=new Set(["access_token","refresh_token","type","expires_at","expires_in","token_type","sb"]);
var allowedQuery=new Set(["code","sb_flow_id","next","error","error_code","error_description"]);
var values=function(params,name){return params.getAll(name);};
var one=function(params,name){var found=values(params,name);return found.length===1&&found[0]?found[0]:null;};
var uniqueKnown=function(params,allowed){for(var key of params.keys()){if(!allowed.has(key)||values(params,key).length!==1)return false;}return true;};
var optionalEmpty=function(params,name){var found=values(params,name);return found.length===0||(found.length===1&&found[0]==="");};
var navigate=function(path){window.location.replace(path);};
var requestEmail=function(){return new Promise(function(resolve,reject){
var form=document.getElementById("callback-email-form");
var input=document.getElementById("callback-email");
if(!form||!input){reject(new Error());return;}
form.hidden=false;
input.focus();
form.addEventListener("submit",function(event){
event.preventDefault();
var email=input.value.trim();
if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
input.setCustomValidity("invalid");
input.reportValidity();
input.setCustomValidity("");
return;
}
form.hidden=true;
resolve(email);
},{once:false});
});};
void(async function(){
try{
var url=new URL(window.location.href);
var query=url.searchParams;
var hash=new URLSearchParams(url.hash.startsWith("#")?url.hash.slice(1):url.hash);
window.history.replaceState(null,"",url.pathname);
var payload={kind:"error"};
var next=one(query,"next");
var hasHash=Array.from(hash.keys()).length>0;
var hasCode=values(query,"code").length>0;
var hasError=values(query,"error").length>0||values(hash,"error").length>0;
if(!hasError&&hasHash&&!hasCode&&uniqueKnown(hash,allowedHash)&&optionalEmpty(hash,"sb")&&uniqueKnown(query,allowedQuery)){
var accessToken=one(hash,"access_token");
var refreshToken=one(hash,"refresh_token");
var type=one(hash,"type");
if(accessToken&&accessToken.length<=8192&&refreshToken&&refreshToken.length<=4096&&(type==="invite"||type==="recovery")){
payload={kind:"implicit",accessToken:accessToken,refreshToken:refreshToken,type:type};
if(next)payload.next=next;
}
}else if(!hasError&&!hasHash&&hasCode&&uniqueKnown(query,allowedQuery)){
var code=one(query,"code");
var flowId=values(query,"sb_flow_id").length?one(query,"sb_flow_id"):undefined;
if(code&&code.length<=2048&&(flowId===undefined||(flowId!==null&&/^[A-Za-z0-9_-]{8,64}$/.test(flowId)))){
payload={kind:"pkce",code:code};
if(flowId)payload.flowId=flowId;
if(next)payload.next=next;
}
}
if(payload.kind==="implicit")payload.email=await requestEmail();
var controller=new AbortController();
var timeout=window.setTimeout(function(){controller.abort();},15000);
try{
var response=await window.fetch(options.endpoint,{
method:"POST",
credentials:"same-origin",
cache:"no-store",
headers:{"content-type":"application/json"},
body:JSON.stringify(payload),
signal:controller.signal
});
var result=await response.json();
if(!response.ok||typeof result.redirect!=="string"||!result.redirect.startsWith("/admin/"))throw new Error();
navigate(result.redirect);
}finally{
window.clearTimeout(timeout);
}
}catch(error){
navigate(options.errorPath);
}
})();
})(__CALLBACK_OPTIONS__);`;

function inlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

/** Inline source lets the callback remove credentials before loading any framework bundle. */
export function adminCallbackBrowserScript(options: CallbackBrowserOptions = {}): string {
  const resolved: Required<CallbackBrowserOptions> = {
    endpoint: options.endpoint ?? "/admin/auth/callback",
    errorPath: options.errorPath ?? "/admin/login?error=link",
    previewPath: options.previewPath ?? "/admin/login?error=preview",
  };
  return CALLBACK_BROWSER_RUNTIME.replace("__CALLBACK_OPTIONS__", inlineJson(resolved));
}
