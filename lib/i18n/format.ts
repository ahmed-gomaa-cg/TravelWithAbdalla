import type { AppLocale } from "./localized";

export function formatNumber(value:number,locale:AppLocale):string{
 return new Intl.NumberFormat(locale==="ar"?"ar-EG-u-nu-latn":"en-GB",{maximumFractionDigits:2}).format(value);
}
export function formatMoney(value:number,locale:AppLocale,currency:string):string{
 return `${formatNumber(value,locale)} ${currency}`;
}

const localeName=(locale:AppLocale)=>locale==="ar"?"ar-EG-u-nu-latn":"en-GB";
const dayPeriod=(locale:AppLocale,isMorning:boolean)=>locale==="ar"?(isMorning?"\u0635\u0628\u0627\u062d\u064b\u0627":"\u0645\u0633\u0627\u0621\u064b"):(isMorning?"AM":"PM");

/** Formats a stored 24-hour time for display without changing its stored value. */
export function formatTime(value:string,locale:AppLocale):string{
 const match=/^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value.trim());
 if(!match)return value;
 const hour=Number(match[1]);
 if(hour>23||Number(match[2])>59)return value;
 return `${hour%12||12}:${match[2]} ${dayPeriod(locale,hour<12)}`;
}

/** Formats an instant in Cairo while replacing only Intl's abbreviated day-period part. */
export function formatCairoDateTime(value:Date|string|number,locale:AppLocale,options:Intl.DateTimeFormatOptions={day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"}):string{
 const date=value instanceof Date?value:new Date(value);
 const formatter=new Intl.DateTimeFormat(localeName(locale),{...options,timeZone:"Africa/Cairo",hour12:true});
 const morning=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Cairo",hour:"numeric",hour12:true}).formatToParts(date).find(part=>part.type==="dayPeriod")?.value.toLowerCase()==="am";
 return formatter.formatToParts(date).map(part=>part.type==="dayPeriod"?dayPeriod(locale,morning):part.value).join("");
}
