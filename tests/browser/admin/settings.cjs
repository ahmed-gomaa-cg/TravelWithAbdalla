/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("../../../lib/content/settings-registry.json");
const common = require("../../../messages/admin/common.json");
const copy = require("../../../messages/admin/settings.json");

const help = (key) => registry.find((entry) => entry.key === key).help.ar;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const setValue = (selector, value) => `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing '+${JSON.stringify(selector)});const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`;
const visible = "(el)=>el.getClientRects().length>0";
const noOverflow = "document.documentElement.scrollWidth <= document.documentElement.clientWidth";
// Buttons, inputs, selects and summaries a thumb has to hit (checkbox inputs are covered by their 44px label).
const smallTargets = `[...document.querySelectorAll('button,select,summary,input:not([type=checkbox]):not([type=hidden])')].filter(${visible}).filter((el)=>el.getBoundingClientRect().height<43.5).map((el)=>el.tagName+':'+(el.getAttribute('aria-label')||el.textContent||'').trim().slice(0,30))`;

module.exports = {
  name: "settings",
  async run(ctx) {
    const { message_templates: seededTemplates } = await import("../../../supabase/seed/demo-data.mjs");
    const expectedTemplateKeys = seededTemplates.map((template) => template.key).sort();
    await ctx.loginDemo("owner");

    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.goto(`/admin/settings?w=${width}`);
      await ctx.wait("document.querySelectorAll('[data-setting]').length > 0");
      await ctx.check(await ctx.evaluate(noOverflow), `settings overflow at ${width}px`);
      const groups = await ctx.evaluate("[...document.querySelectorAll('[data-group]')].map((el)=>el.dataset.group)");
      for (const group of ["branding", "contact", "social", "booking", "payment", "notifications", "features", "seo", "ui_copy"]) await ctx.check(groups.includes(group), `settings group ${group} missing at ${width}px`);
      await ctx.check(!(await ctx.evaluate("!!document.querySelector('[data-setting^=\"announcement.\"]')")), "announcement belongs to the content module");
      await ctx.check((await ctx.evaluate("document.querySelectorAll('[data-setting]').length")) > 40, "settings generated from the registry");
      // Field kinds: text, bilingual tabs, number, toggle, media select.
      await ctx.check(await ctx.evaluate("!!document.querySelector('[data-setting=\"contact.phone\"] input[type=tel]')"), "phone field");
      await ctx.check(await ctx.evaluate("document.querySelectorAll('[data-setting=\"branding.site_name\"] [role=tab]').length === 2"), "bilingual tabs");
      await ctx.check(await ctx.evaluate("!!document.querySelector('[data-setting=\"booking.deposit_percent\"] input[type=number]')"), "number field");
      await ctx.check(await ctx.evaluate("!!document.querySelector('[data-setting=\"features.show_reviews\"] input[role=switch]')"), "toggle");
      await ctx.check(await ctx.evaluate("!!document.querySelector('[data-setting=\"branding.logo_icon\"] select')"), "media select");
      // Deposit, hold hours and max requests help is visible next to the field.
      for (const key of ["booking.deposit_percent", "booking.seat_hold_hours", "booking.max_requests_per_phone_per_day"]) {
        await ctx.check(await ctx.evaluate(`document.querySelector('[data-setting="${key}"]').innerText.includes(${JSON.stringify(help(key))})`), `help text for ${key}`);
      }
      await ctx.check(await ctx.evaluate("document.querySelector('[data-setting=\"booking.deposit_percent\"]').innerText.includes('0') && /25/.test(document.querySelector('[data-setting=\"booking.deposit_percent\"]').innerText)"), "deposit default shown");
      const small = await ctx.evaluate(smallTargets);
      await ctx.check(small.length === 0, `targets under 44px at ${width}px: ${small.join(", ")}`);
      await ctx.screenshot(`settings-owner-${width}`);
    }

    // Client-side validation uses the registry validators.
    await ctx.viewport(360);
    await ctx.goto("/admin/settings");
    await ctx.wait("document.querySelectorAll('[data-setting]').length > 0");
    await pause(600);
    await ctx.evaluate(setValue('[data-setting="booking.deposit_percent"] input[type=number]', "150"));
    await ctx.wait("!!document.querySelector('[data-setting=\"booking.deposit_percent\"] [role=alert]')");
    await ctx.check(await ctx.evaluate("[...document.querySelectorAll('[data-setting=\"booking.deposit_percent\"] button')].find((b)=>b.textContent.trim()===" + JSON.stringify(copy.ui.save) + ").disabled"), "invalid deposit disables save");
    await ctx.evaluate(setValue('[data-setting="contact.phone"] input[type=tel]', "abc"));
    await ctx.wait("!!document.querySelector('[data-setting=\"contact.phone\"] [role=alert]')");
    await ctx.check(await ctx.evaluate(`document.querySelector('[data-setting="contact.phone"] [role=alert]').innerText.includes(${JSON.stringify(copy.ui.error_phone)})`), "phone error is Arabic");

    // DEMO writes are read-only: a valid save and a reset both return the preview message.
    await ctx.evaluate(setValue('[data-setting="booking.deposit_percent"] input[type=number]', "30"));
    await ctx.evaluate("[...document.querySelectorAll('[data-setting=\"booking.deposit_percent\"] button')].find((b)=>b.textContent.trim()===" + JSON.stringify(copy.ui.save) + ").click()");
    await ctx.wait(`document.querySelector('[data-setting="booking.deposit_percent"]').innerText.includes(${JSON.stringify(common.demoReadOnly)})`);
    await ctx.check(true, "demo save is read-only");
    await ctx.evaluate("window.confirm = () => true");
    await ctx.evaluate(`(()=>{const reset=[...document.querySelectorAll('[data-setting="branding.logo_icon"] button')].find((b)=>b.textContent.trim()===${JSON.stringify(copy.ui.resetDefault)});if(!reset)throw Error('seeded logo is a saved value and offers a reset');reset.click()})()`);
    await ctx.wait(`document.querySelector('[data-setting="branding.logo_icon"]').innerText.includes(${JSON.stringify(common.demoReadOnly)})`);

    // Message templates.
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.goto(`/admin/settings/templates?w=${width}`);
      await ctx.wait("document.querySelectorAll('[data-template]').length > 0");
      await ctx.check(await ctx.evaluate(noOverflow), `templates overflow at ${width}px`);
      const renderedTemplateKeys = await ctx.evaluate("[...document.querySelectorAll('[data-template]')].map((el)=>el.dataset.template).sort()");
      await ctx.check(JSON.stringify(renderedTemplateKeys) === JSON.stringify(expectedTemplateKeys), `seeded template keys: expected ${expectedTemplateKeys.length}, rendered ${renderedTemplateKeys.length}`);
      await ctx.check((await ctx.evaluate("document.querySelectorAll('[role=tab]').length")) === expectedTemplateKeys.length * 2, "arabic and english tabs per seeded template");
      await ctx.check((await ctx.evaluate("document.querySelectorAll('textarea').length")) === expectedTemplateKeys.length, "one body editor per seeded template");
      const small = await ctx.evaluate(smallTargets);
      await ctx.check(small.length === 0, `template targets under 44px at ${width}px: ${small.join(", ")}`);
      await ctx.screenshot(`settings-templates-${width}`);
    }
    await ctx.viewport(360);
    await pause(600);
    const card = '[data-template="whatsapp.review_request"]';
    await ctx.check(await ctx.evaluate(`document.querySelectorAll('${card} section button').length === 2`), "chips come from the code allowlist (two for review_request)");
    await ctx.check(await ctx.evaluate(`document.querySelector('${card} [data-preview]').innerText.trim().length > 0 && !/[{}]/.test(document.querySelector('${card} [data-preview]').innerText)`), "preview rendered with sample values");
    // Insert at the cursor: put the caret at the start, click the first chip.
    await ctx.evaluate(`(()=>{const area=document.querySelector('${card} textarea');area.focus();area.setSelectionRange(0,0)})()`);
    await ctx.evaluate(`document.querySelector('${card} section button').click()`);
    await ctx.wait(`document.querySelector('${card} textarea').value.startsWith('{')`);
    await ctx.check(await ctx.evaluate(`/^\\{[a-z_]+\\}/.test(document.querySelector('${card} textarea').value)`), "chip inserted at the cursor");
    // Live validation: an unknown placeholder is reported and blocks saving.
    await ctx.evaluate(setValue(`${card} textarea`, "{ref} {bogus_name}"));
    await ctx.wait(`!!document.querySelector('${card} [role=alert]')`);
    await ctx.check(await ctx.evaluate(`document.querySelector('${card} [role=alert]').innerText.includes('{ref}')`), "unknown placeholder named in the message");
    await ctx.check(await ctx.evaluate(`[...document.querySelectorAll('${card} button')].find((b)=>b.textContent.trim()===${JSON.stringify(copy.templatesUi.save)}).disabled`), "invalid template cannot be saved");
    // A valid edit saves in DEMO as read-only.
    await ctx.evaluate(setValue(`${card} textarea`, "{customer_name}"));
    await ctx.wait(`![...document.querySelectorAll('${card} button')].find((b)=>b.textContent.trim()===${JSON.stringify(copy.templatesUi.save)}).disabled`);
    await ctx.evaluate(`[...document.querySelectorAll('${card} button')].find((b)=>b.textContent.trim()===${JSON.stringify(copy.templatesUi.save)}).click()`);
    await ctx.wait(`document.querySelector('${card}').innerText.includes(${JSON.stringify(common.demoReadOnly)})`);

    // Staff cannot reach the owner-only screens.
    await ctx.loginDemo("staff");
    for (const route of ["/admin/settings", "/admin/settings/templates"]) {
      await ctx.goto(route);
      await ctx.check(await ctx.evaluate("location.pathname === '/admin/no-access'"), `staff must not open ${route}`);
    }
    await ctx.check(ctx.consoleErrors.length === 0, `browser console errors: ${ctx.consoleErrors.join(" | ")}`);
  },
};
