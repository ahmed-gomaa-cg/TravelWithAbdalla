/* eslint-disable @typescript-eslint/no-require-imports */
const common = require("../../../messages/admin/common.json");
const copy = require("../../../messages/admin/users.json");

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const setValue = (selector, value) => `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing '+${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`;
const visible = "(el)=>el.getClientRects().length>0";
const noOverflow = "document.documentElement.scrollWidth <= document.documentElement.clientWidth";
const smallTargets = `[...document.querySelectorAll('button,select,summary,input:not([type=checkbox]):not([type=hidden])')].filter(${visible}).filter((el)=>el.getBoundingClientRect().height<43.5).map((el)=>el.tagName+':'+(el.getAttribute('aria-label')||el.textContent||'').trim().slice(0,30))`;
// Rows are rendered twice (table and cards); only the visible copy counts.
const visibleUser = (id) => `[...document.querySelectorAll('[data-user="${id}"]')].find(${visible})`;
const buttonIn = (scope, label) => `[...${scope}.querySelectorAll('button')].find((b)=>b.textContent.trim()===${JSON.stringify(label)})`;

module.exports = {
  name: "users",
  async run(ctx) {
    await ctx.loginDemo("owner");

    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.goto(`/admin/users?w=${width}`);
      await ctx.wait("document.querySelectorAll('[data-user]').length > 0");
      await ctx.check(await ctx.evaluate(noOverflow), `users overflow at ${width}px`);
      const text = await ctx.evaluate("document.body.innerText");
      for (const user of copy.demo.users) {
        await ctx.check(text.includes(user.name), `demo user ${user.name} listed at ${width}px`);
        await ctx.check(text.includes(user.email), `email of ${user.name} listed at ${width}px`);
      }
      await ctx.check(text.includes(copy.ui.self), "own account is marked");
      await ctx.check(text.includes(copy.ui.demoNote), "demo note shown");
      await ctx.check(await ctx.evaluate("!!document.querySelector('[data-invite-form] input[type=email]')"), "invite form renders");
      await ctx.check(await ctx.evaluate("document.querySelectorAll('[data-invite-form] select option').length === 2"), "role choices are owner and staff");
      await ctx.check(await ctx.evaluate("!document.querySelector('input[type=password]')"), "no password field in the app");
      const small = await ctx.evaluate(smallTargets);
      await ctx.check(small.length === 0, `targets under 44px at ${width}px: ${small.join(", ")}`);
      await ctx.screenshot(`users-owner-${width}`);
    }

    // The signed-in account cannot deactivate itself.
    await ctx.viewport(360);
    await ctx.goto("/admin/users");
    await ctx.wait("document.querySelectorAll('[data-user]').length > 0");
    await pause(600);
    await ctx.check(await ctx.evaluate(`${buttonIn(visibleUser("demo-user-1"), copy.ui.deactivate)}.disabled`), "self deactivate is disabled");
    await ctx.check(await ctx.evaluate(`!${buttonIn(visibleUser("demo-user-2"), copy.ui.deactivate)}.disabled`), "other users can be deactivated");

    // DEMO writes are read-only: reactivate, deactivate (confirmed), role change and invite.
    await ctx.evaluate(`${buttonIn(visibleUser("demo-user-4"), copy.ui.reactivate)}.click()`);
    await ctx.wait(`${visibleUser("demo-user-4")}.innerText.includes(${JSON.stringify(common.demoReadOnly)})`);
    await ctx.evaluate("window.confirm = () => true");
    await ctx.evaluate(`${buttonIn(visibleUser("demo-user-2"), copy.ui.deactivate)}.click()`);
    await ctx.wait(`${visibleUser("demo-user-2")}.innerText.includes(${JSON.stringify(common.demoReadOnly)})`);
    await ctx.evaluate(`(()=>{const select=${visibleUser("demo-user-3")}.querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,'owner');select.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await ctx.wait(`${visibleUser("demo-user-3")}.innerText.includes(${JSON.stringify(common.demoReadOnly)})`);
    await ctx.check(await ctx.evaluate(`${visibleUser("demo-user-3")}.querySelector('select').value === 'staff'`), "a refused role change snaps back");

    await ctx.evaluate(setValue("[data-invite-form] input[type=email]", "new.person@example.com"));
    await ctx.evaluate(setValue("[data-invite-form] input:not([type=email])", "Sara"));
    await ctx.evaluate("document.querySelector('[data-invite-form] button[type=submit]').click()");
    await ctx.wait(`document.querySelector('[data-invite-form]').innerText.includes(${JSON.stringify(common.demoReadOnly)})`);
    // Client-side validation reports a bad e-mail without calling the server.
    await ctx.evaluate(setValue("[data-invite-form] input[type=email]", "not-an-email"));
    await ctx.evaluate("document.querySelector('[data-invite-form] button[type=submit]').click()");
    await ctx.wait(`document.querySelector('[data-invite-form]').innerText.includes(${JSON.stringify(copy.ui.invalidEmail)})`);

    // Staff cannot reach the users screen.
    await ctx.loginDemo("staff");
    await ctx.goto("/admin/users");
    await ctx.check(await ctx.evaluate("location.pathname === '/admin/no-access'"), "staff must not open the users screen");
    await ctx.check(ctx.consoleErrors.length === 0, `browser console errors: ${ctx.consoleErrors.join(" | ")}`);
  },
};
