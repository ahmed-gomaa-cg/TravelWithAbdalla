/* eslint-disable @typescript-eslint/no-require-imports */
const shell = require("../../../messages/admin/shell.json");

const noOverflow = "document.documentElement.scrollWidth <= document.documentElement.clientWidth";
const visible = "(el)=>el.getClientRects().length>0";
const smallTargets = `[...document.querySelectorAll('button,input:not([type=hidden])')].filter(${visible}).filter((el)=>el.getBoundingClientRect().height<43.5).map((el)=>el.tagName+':'+(el.name||el.textContent||'').trim().slice(0,30))`;
const setValue = (selector, value) => `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing '+${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`;

module.exports = {
  name: "auth",
  async run(ctx) {
    await ctx.clearCookies();

    // The login page carries the forgot-password form at both widths.
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.goto(`/admin/login?w=${width}`);
      await ctx.wait("!!document.querySelector('[data-forgot-form]')");
      const text = await ctx.evaluate("document.querySelector('[data-forgot-form]').innerText");
      await ctx.check(text.includes(shell.auth.forgotTitle), `forgot form heading at ${width}px`);
      await ctx.check(await ctx.evaluate("!!document.querySelector('[data-forgot-form] input[type=email]')"), "forgot form has an e-mail field");
      await ctx.check(await ctx.evaluate(noOverflow), `login overflow at ${width}px`);
      const small = await ctx.evaluate(smallTargets);
      await ctx.check(small.length === 0, `targets under 44px at ${width}px: ${small.join(", ")}`);
      await ctx.screenshot(`auth-login-${width}`);
    }

    // DEMO answers the forgot form with a preview note (nothing is sent) and validates the address.
    await ctx.evaluate(setValue("[data-forgot-form] input[type=email]", "owner@example.com"));
    await ctx.evaluate("document.querySelector('[data-forgot-form] button').click()");
    await ctx.wait(`document.querySelector('[data-forgot-form]').innerText.includes(${JSON.stringify(shell.auth.forgotPreview)})`);

    // A bogus link token lands on the login page; in DEMO it is the preview message.
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.goto(`/admin/login?from=${width}`); // the harness waits for the URL to change
      await ctx.goto(`/admin/auth/confirm?token_hash=bogus${width}&type=invite&next=/admin/set-password`);
      await ctx.check(await ctx.evaluate("location.pathname === '/admin/login' && location.search === '?error=preview'"), `bogus token redirects to the login page at ${width}px`);
      await ctx.check((await ctx.evaluate("document.querySelector('[data-login-error]').innerText")).includes(shell.auth.previewError), "preview message is shown");
      await ctx.check(!(await ctx.evaluate("location.href")).includes("bogus"), "the token is not echoed in the URL");
      await ctx.check(await ctx.evaluate(noOverflow), `login with error overflow at ${width}px`);
      await ctx.screenshot(`auth-confirm-preview-${width}`);
    }

    // The link-failure message (live mode redirects here) renders in Arabic.
    await ctx.viewport(360);
    await ctx.goto("/admin/login?error=link");
    await ctx.check((await ctx.evaluate("document.querySelector('[data-login-error]').innerText")).includes(shell.auth.linkError), "link error message is shown");
    await ctx.screenshot("auth-login-link-error-360");

    // An unsafe next is ignored by the route (DEMO still lands on login) and unknown error codes show nothing.
    await ctx.goto("/admin/auth/confirm?token_hash=x&type=invite&next=https://evil.example");
    await ctx.check(await ctx.evaluate("location.hostname === 'localhost' && location.pathname === '/admin/login'"), "open redirect attempt stays on the site");
    await ctx.goto("/admin/login?error=unknown");
    await ctx.check(await ctx.evaluate("!document.querySelector('[data-login-error]')"), "unknown error codes render nothing");

    // set-password without a session goes to login.
    await ctx.clearCookies();
    await ctx.goto("/admin/set-password");
    await ctx.check(await ctx.evaluate("location.pathname === '/admin/login'"), "set-password requires a session");

    // In the DEMO preview the page shows a note instead of a usable form; both widths stay tidy.
    await ctx.goto("/admin/login?step=demo"); // the harness waits for the URL to change
    await ctx.loginDemo("owner");
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.goto(`/admin/set-password?w=${width}`);
      await ctx.wait("!!document.querySelector('[data-preview-note]')");
      await ctx.check((await ctx.evaluate("document.body.innerText")).includes(shell.auth.demo), "preview note on set-password");
      await ctx.check(await ctx.evaluate("!document.querySelector('input[type=password]')"), "no password field in the preview");
      await ctx.check(await ctx.evaluate(noOverflow), `set-password overflow at ${width}px`);
      const small = await ctx.evaluate(smallTargets);
      await ctx.check(small.length === 0, `targets under 44px at ${width}px: ${small.join(", ")}`);
      await ctx.screenshot(`auth-set-password-${width}`);
    }

    await ctx.check(ctx.consoleErrors.length === 0, `browser console errors: ${ctx.consoleErrors.join(" | ")}`);
  },
};
