// Actual server markup with injected public rows, not merely registry declarations.
// Use the installed TypeScript compiler and Node hooks; no test/bundler dependency is added.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { seedTables } from '../supabase/seed/demo-data.mjs';
import { emptyTables, publicCatalog } from '../lib/public/catalog.ts';
import { resolveSettings } from '../lib/content/settings.ts';
import { resolveUiCopy } from '../lib/content/ui-copy.ts';
import { readJson, root } from './helpers.mjs';
registerHooks({
 resolve(specifier,context,next){
  if(specifier==='server-only')return {url:'data:text/javascript,export {};',shortCircuit:true};
  // Only request-context functions are mocked; the actual rendering components and row helpers run.
  if(specifier==='next-intl/server')return {url:'data:text/javascript,export function getLocale(){throw Error("Unexpected request context in pure fixture")} export const getMessages=getLocale;',shortCircuit:true};
  if(specifier==='next/image')return {url:'data:text/javascript,import React from '+JSON.stringify(pathToFileURL(path.join(root,'node_modules/react/index.js')).href)+';export default function Image({fill,priority,sizes,unoptimized,onError,...props}){return React.createElement("img",props)}',shortCircuit:true};
  let target;
  if(specifier.startsWith('@/'))target=path.join(root,specifier.slice(2));
  else if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:'))target=path.resolve(path.dirname(fileURLToPath(context.parentURL)),specifier);
  if(target&&!path.extname(target))for(const ext of ['.ts','.tsx'])if(fs.existsSync(target+ext))return {url:pathToFileURL(target+ext).href,shortCircuit:true};
  return next(specifier,context);
 },
 load(url,context,next){if(url.startsWith('file:')&&/\.(?:tsx|ts)$/.test(url)&&!url.includes('node_modules'))return {format:'module',shortCircuit:true,source:ts.transpileModule(fs.readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText};return next(url,context);}
});
const {ContentSections}=await import('../components/site/ContentSections.tsx');
const {SiteFooter}=await import('../components/site/SiteFooter.tsx');
const rows=()=>Object.assign(emptyTables(),...seedTables.filter(t=>t.table in emptyTables()).map(t=>({[t.table]:structuredClone(t.rows)})));
const render=input=>{const c=publicCatalog(input,'demo','2026-10-22T12:00:00Z');const settings=resolveSettings(c.site_settings),labels=resolveUiCopy(readJson('messages/en.json'),c.site_settings,'en').messages.Site;return renderToStaticMarkup(React.createElement(ContentSections,{v:{c,settings,labels,locale:'en'},pageKey:'home'}));};
const renderFooter=(input,locale)=>{const c=publicCatalog(input,'demo','2026-10-22T12:00:00Z');const settings=resolveSettings(c.site_settings),labels=resolveUiCopy(readJson(`messages/${locale}.json`),c.site_settings,locale).messages.Site;return renderToStaticMarkup(React.createElement(SiteFooter,{v:{c,settings,labels,locale}}));};
test('actual home markup reflects owner text/media override, section hide and ordering',()=>{const i=rows();const hero=i.content_sections.find(s=>s.section_key==='hero');hero.title_en='OWNER FIXTURE HEADING';hero.media_id=i.media_assets.find(m=>m.external_url?.includes('photo-154094')).id;const type=i.content_sections.find(s=>s.section_key==='types');type.sort_order=1;i.content_sections.find(s=>s.section_key==='upcoming').is_visible=false;const html=render(i);assert.ok(html.includes('OWNER FIXTURE HEADING'));assert.ok(html.includes('photo-154094'));assert.ok(!html.includes('data-section="upcoming"'));assert.ok(html.indexOf('data-section="types"')<html.indexOf('OWNER FIXTURE HEADING'));});
test('actual dynamic type cards include a fifth owner-added type and route',()=>{const i=rows();i.trip_types.push({...i.trip_types[0],id:'fifth-type',slug:'slow-escapes',name_en:'OWNER NEW TYPE'});const html=render(i);assert.ok(html.includes('OWNER NEW TYPE'));assert.ok(html.includes('/en/trip-types/slow-escapes'));});
test('actual markup honors feature hide and registered interface copy overrides',()=>{const i=rows();i.site_settings.find(s=>s.key==='features.show_reviews').value_boolean=false;i.site_settings.find(s=>s.key==='features.show_blog').value_boolean=false;i.site_settings.find(s=>s.key==='ui_copy.site.search').value_en='OWNER SEARCH LABEL';const html=render(i);assert.ok(html.includes('OWNER SEARCH LABEL'));assert.ok(!html.includes('data-section="reviews"'));assert.ok(!html.includes('data-section="journal"'));});
test('unpublished parent and hidden item cannot leak through the actual section renderer',()=>{const i=rows();i.content_items[0].is_visible=false;assert.ok(!render(i).includes(i.content_items[0].title_en));i.content_pages.find(p=>p.page_key==='home').is_published=false;const html=render(i);assert.ok(!html.includes('Your invitation to discover Egypt'));assert.ok(!html.includes('data-section='));});
test('unknown section kind never becomes an executable page builder',()=>{const i=rows();i.content_sections.push({...i.content_sections[0],id:'unknown',section_key:'unknown',kind:'arbitrary_script',title_en:'MUST NOT RENDER'});assert.ok(!render(i).includes('MUST NOT RENDER'));});
test('actual public footer renders the localized developer credit without changing business contacts',()=>{for(const locale of ['ar','en']){const i=rows();i.site_settings.find(row=>row.key==='contact.phone').value_text='+201012345678';i.site_settings.find(row=>row.key==='social.facebook_url').value_text='https://business.example/facebook';const messages=readJson(`messages/${locale}.json`).Site;const html=renderFooter(i,locale);assert.ok(html.includes(messages.developerCreditPrefix),locale);assert.ok(html.includes('<bdi class="developer-credit-name" lang="en" dir="ltr">Eng. Ahmed Gomaa</bdi>'),locale);assert.ok(html.includes(`aria-label="${messages.developerCreditNav}"`),locale);for(const [label,url] of [[messages.developerCreditFacebook,messages.developerCreditFacebookUrl],[messages.developerCreditLinkedIn,messages.developerCreditLinkedInUrl]]){assert.ok(html.includes(`href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`),`${locale} ${label}`);assert.equal(html.split(url).length-1,1,`${locale} ${url}`);}assert.ok(html.includes('href="tel:+201012345678"'),locale);assert.ok(html.includes('href="https://business.example/facebook" target="_blank" rel="noopener noreferrer">facebook</a>'),locale);assert.ok(html.indexOf(messages.footerNote)<html.indexOf('data-developer-credit="true"'),locale);}});
