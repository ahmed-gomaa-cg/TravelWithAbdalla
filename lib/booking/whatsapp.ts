import { renderTemplate, templateBodyFor, validateMessageTemplate, type MessageTemplate } from "../content/templates.ts";
import { toWhatsAppDigits } from "../content/settings.ts";
import type { AppLocale } from "../i18n/localized.ts";
import { formatNumber } from "../i18n/format.ts";

export function bookingDateLabel(date:string,locale:AppLocale){
 return new Intl.DateTimeFormat(locale==="ar"?"ar-EG-u-nu-latn":"en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Cairo"}).format(new Date(`${date.slice(0,10)}T12:00:00+02:00`));
}
export function bookingMoneyLabel(amount:number,locale:AppLocale){return formatNumber(amount,locale);}
export function buildBookingWhatsApp({phone,template,locale,values}:{phone:string|null;template:MessageTemplate;locale:AppLocale;values:Record<string,string|number|null|undefined>}){
 const digits=toWhatsAppDigits(phone);if(!digits||!validateMessageTemplate(template.key,templateBodyFor(template,locale).value).ok)return null;
 try{return `https://wa.me/${digits}?text=${encodeURIComponent(renderTemplate(templateBodyFor(template,locale).value,values))}`;}catch{return null;}
}
