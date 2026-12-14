"use client";
import Script from "next/script";
import { useCallback, useEffect, useRef } from "react";

declare global {
 interface Window {
  turnstile?:{
   render:(element:HTMLElement,options:{sitekey:string;callback:(token:string)=>void;"expired-callback"?:()=>void;"error-callback"?:()=>void;"response-field"?:boolean})=>string;
   reset:(id:string)=>void;
   remove:(id:string)=>void;
  };
 }
}

export function TurnstileWidget({resetSignal}:{resetSignal?:unknown}={}){
 const ref=useRef<HTMLDivElement>(null);
 const token=useRef<HTMLInputElement>(null);
 const widget=useRef<string|null>(null);
 const key=process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
 const setToken=useCallback((value:string)=>{
  if(token.current)token.current.value=value;
 },[]);
 const render=useCallback(()=>{
  if(!key||!ref.current||!window.turnstile||widget.current)return;
  widget.current=window.turnstile.render(ref.current,{sitekey:key,callback:setToken,"expired-callback":()=>setToken(""),"error-callback":()=>setToken(""),"response-field":false});
 },[key,setToken]);
 useEffect(()=>{
  render();
  return ()=>{
   setToken("");
   if(widget.current&&window.turnstile)window.turnstile.remove(widget.current);
   widget.current=null;
  };
 },[render,setToken]);
 useEffect(()=>{
  if(resetSignal===undefined||resetSignal===null)return;
  setToken("");
  if(widget.current&&window.turnstile)window.turnstile.reset(widget.current);
 },[resetSignal,setToken]);
 if(!key)return null;
 return <><input ref={token} type="hidden" name="turnstile_token"/><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={render}/><div ref={ref} className="turnstile-widget"/></>;
}
