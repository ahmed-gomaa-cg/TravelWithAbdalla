const routes = ["/admin/content/blog", "/admin/content/faqs", "/admin/content/pages", "/admin/content/navigation", "/admin/content/announcement", "/admin/content/media"];
module.exports = {
  name: "admin content",
  async run(ctx) {
    await ctx.loginDemo("owner");
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      for (const route of routes) {
        await ctx.goto(route);
        await ctx.check(await ctx.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), `content overflow at ${width}px on ${route}`);
        await ctx.check(await ctx.evaluate("document.querySelectorAll('[role=tab]').length >= 2"), `bilingual tabs missing on ${route}`);
      }
      await ctx.screenshot(`content-owner-${width}`);
    }
    await ctx.goto("/admin/content/announcement");
    await ctx.evaluate("document.querySelector('button[type=submit]')?.click()");
    await ctx.wait("document.body.innerText.includes('DEMO') || document.body.innerText.includes('للقراءة')");
    await ctx.check(await ctx.evaluate("document.body.innerText.includes('DEMO') || document.body.innerText.includes('للقراءة')"), "demo write should be read-only");
    await ctx.loginDemo("staff");
    await ctx.goto("/admin/content/blog");
    await ctx.check(await ctx.evaluate("location.pathname === '/admin/no-access'"), "staff should not access content module");
    await ctx.check(ctx.consoleErrors.length === 0, `browser console errors: ${ctx.consoleErrors.join(" | ")}`);
  },
};
