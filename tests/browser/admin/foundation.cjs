const ownerRoutes = ["/admin", "/admin/bookings", "/admin/manifest", "/admin/trips", "/admin/departures", "/admin/catalog/destinations", "/admin/catalog/types", "/admin/catalog/pickups", "/admin/offers", "/admin/reviews", "/admin/inquiries", "/admin/content/blog", "/admin/content/faqs", "/admin/content/pages", "/admin/content/navigation", "/admin/content/announcement", "/admin/content/media", "/admin/reports", "/admin/settings", "/admin/settings/templates", "/admin/users"];
const ownerOnly = ["/admin/catalog/destinations", "/admin/catalog/types", "/admin/catalog/pickups", "/admin/offers", "/admin/inquiries", "/admin/content/blog", "/admin/content/faqs", "/admin/content/pages", "/admin/content/navigation", "/admin/content/announcement", "/admin/content/media", "/admin/reports", "/admin/settings", "/admin/settings/templates", "/admin/users"];
module.exports = {
  name: "admin foundation",
  async run(ctx) {
    await ctx.loginDemo("owner");
    await ctx.check(await ctx.evaluate(`document.documentElement.lang==='ar'&&document.documentElement.dir==='rtl'`), "admin document must remain Arabic and RTL");
    await ctx.check(await ctx.evaluate(`document.querySelector('meta[name="robots"]')?.content.includes('noindex')`), "admin page must be noindex");
    for (const width of [360, 768, 1440]) {
      await ctx.viewport(width);
      await ctx.wait(`window.innerWidth===${width}`);
      await ctx.check(await ctx.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), `horizontal overflow at ${width}px`);
      await ctx.screenshot(`admin-owner-${width}`);
    }
    await ctx.viewport(360);
    await ctx.evaluate(`(()=>{const b=document.querySelector('header button[aria-expanded]');b.click()})()`);
    await ctx.check(await ctx.evaluate(`document.querySelector('header button[aria-expanded]')?.getAttribute('aria-expanded')==='true'`), "mobile drawer should open");
    await ctx.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await ctx.check(await ctx.evaluate(`document.querySelector('header button[aria-expanded]')?.getAttribute('aria-expanded')==='false'`), "Escape should close drawer");
    await ctx.viewport(1440);
    for (const route of ownerRoutes) {
      const status = await ctx.evaluate(`fetch(${JSON.stringify(route)}).then(r=>r.status)`);
      await ctx.check(status === 200, `owner route ${route} returned ${status}`);
    }
    await ctx.loginDemo("staff");
    for (const route of ownerOnly) {
      const finalUrl = await ctx.evaluate(`fetch(${JSON.stringify(route)}).then(r=>r.url)`);
      await ctx.check(new URL(finalUrl).pathname === "/admin/no-access", `staff was not blocked from ${route}: ${finalUrl}`);
    }
    await ctx.clearCookies();
    await ctx.goto("/admin");
    await ctx.wait(`location.pathname==='/admin/login'`);
    const englishStatus = await ctx.evaluate("fetch('/en/admin').then(r=>r.status)");
    await ctx.check(englishStatus === 404, `/en/admin should be 404, received ${englishStatus}`);
    const publicDocument = await ctx.evaluate(`fetch('/').then(async response=>({status:response.status,html:await response.text()}))`);
    await ctx.check(publicDocument.status === 200 && /<html[^>]*lang="ar"[^>]*dir="rtl"/.test(publicDocument.html), `public Arabic document behavior changed: status=${publicDocument.status}`);
    await ctx.check(ctx.consoleErrors.length === 0, `browser console errors: ${ctx.consoleErrors.join(" | ")}`);
  },
};
