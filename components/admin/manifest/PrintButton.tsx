"use client";
import copy from "@/messages/admin/manifest.json";
export function PrintButton(){return <button className="min-h-11 rounded-md bg-navy px-4 py-2 text-white print:hidden" onClick={()=>window.print()}>{copy.printNow}</button>;}
