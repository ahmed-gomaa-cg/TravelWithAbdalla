export type TurnstilePolicy={ok:true;mode:"bypass"|"skip"|"verify"}|{ok:false;error:"service_not_configured"};

export type TurnstileFailureReason=
 | "missing_configuration"
 | "missing_token"
 | "siteverify_http_error"
 | "siteverify_invalid_response"
 | "siteverify_network_error"
 | "siteverify_rejected"
 | "siteverify_missing_input_secret"
 | "siteverify_invalid_input_secret"
 | "siteverify_missing_input_response"
 | "siteverify_invalid_input_response"
 | "siteverify_bad_request"
 | "siteverify_timeout_or_duplicate"
 | "siteverify_internal_error";

export type TurnstileVerification=
 | {ok:true}
 | {ok:false;error:"service_not_configured"|"turnstile_failed";reason:TurnstileFailureReason};

type TurnstileFetchResponse={ok:boolean;json:()=>Promise<unknown>};
type TurnstileFetch=(input:string,init:RequestInit)=>Promise<TurnstileFetchResponse>;

const SITEVERIFY_REASONS={
 "missing-input-secret":"siteverify_missing_input_secret",
 "invalid-input-secret":"siteverify_invalid_input_secret",
 "missing-input-response":"siteverify_missing_input_response",
 "invalid-input-response":"siteverify_invalid_input_response",
 "bad-request":"siteverify_bad_request",
 "timeout-or-duplicate":"siteverify_timeout_or_duplicate",
 "internal-error":"siteverify_internal_error",
} as const satisfies Record<string,TurnstileFailureReason>;

export function turnstilePolicy({configured,nodeEnv,vercelEnv,bypass,secret,siteKey}:{configured:boolean;nodeEnv:string|undefined;vercelEnv:string|undefined;bypass:string|undefined;secret:string|undefined;siteKey:string|undefined}):TurnstilePolicy{
 if(!configured)return {ok:true,mode:"skip"};
 if(nodeEnv!=="production"&&vercelEnv!=="production"&&bypass==="1")return {ok:true,mode:"bypass"};
 if(!secret?.trim()||!siteKey?.trim())return {ok:false,error:"service_not_configured"};
 return {ok:true,mode:"verify"};
}

function rejectionReason(value:unknown):TurnstileFailureReason{
 if(!value||typeof value!=="object")return "siteverify_invalid_response";
 const result=value as {success?:unknown;"error-codes"?:unknown};
 if(result.success!==false)return "siteverify_invalid_response";
 if(Array.isArray(result["error-codes"])){
  for(const code of result["error-codes"]){
   if(typeof code==="string"&&Object.hasOwn(SITEVERIFY_REASONS,code))return SITEVERIFY_REASONS[code as keyof typeof SITEVERIFY_REASONS];
  }
 }
 return "siteverify_rejected";
}

export async function verifyTurnstile({token,secret,siteKey,remoteIp,fetchImpl=fetch}:{token:string|undefined;secret:string|undefined;siteKey:string|undefined;remoteIp?:string|null;fetchImpl?:TurnstileFetch}):Promise<TurnstileVerification>{
 const normalizedSecret=secret?.trim();
 if(!normalizedSecret||!siteKey?.trim())return {ok:false,error:"service_not_configured",reason:"missing_configuration"};
 const normalizedToken=token?.trim();
 if(!normalizedToken)return {ok:false,error:"turnstile_failed",reason:"missing_token"};
 const body=new URLSearchParams({secret:normalizedSecret,response:normalizedToken,...(remoteIp?.trim()?{remoteip:remoteIp.trim()}:{})});
 let response:TurnstileFetchResponse;
 try{
  response=await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body,cache:"no-store"});
 }catch{
  return {ok:false,error:"turnstile_failed",reason:"siteverify_network_error"};
 }
 if(!response.ok)return {ok:false,error:"turnstile_failed",reason:"siteverify_http_error"};
 let result:unknown;
 try{
  result=await response.json();
 }catch{
  return {ok:false,error:"turnstile_failed",reason:"siteverify_invalid_response"};
 }
 if(result&&typeof result==="object"&&(result as {success?:unknown}).success===true)return {ok:true};
 return {ok:false,error:"turnstile_failed",reason:rejectionReason(result)};
}
