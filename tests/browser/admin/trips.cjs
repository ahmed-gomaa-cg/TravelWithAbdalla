module.exports = {
  name: "admin trips",
  async run(ctx) {
    await ctx.loginDemo("staff");
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.goto("/admin/trips");
      await ctx.check(await ctx.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), `trips list overflow at ${width}px`);
      const editLinks = await ctx.evaluate("[...new Set([...document.querySelectorAll('a[href^=\"/admin/trips/\"]')].map(a=>a.getAttribute('href')).filter(h=>h!=='/admin/trips/new'))].length");
      await ctx.check(editLinks >= 8, `expected eight demo trips at ${width}px, received ${editLinks}`);
      await ctx.screenshot(`trips-list-${width}`);

      const firstEdit = await ctx.evaluate("[...document.querySelectorAll('a[href^=\"/admin/trips/\"]')].map(a=>a.getAttribute('href')).find(h=>h!=='/admin/trips/new')");
      await ctx.goto(firstEdit);
      await ctx.check(await ctx.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), `trip editor overflow at ${width}px`);
      await ctx.check(await ctx.evaluate("document.querySelectorAll('[role=tab]').length >= 12"), `bilingual fields missing at ${width}px`);
      await ctx.check(await ctx.evaluate("document.querySelectorAll('details').length >= 8"), `editor sections missing at ${width}px`);
      await ctx.check(await ctx.evaluate("document.querySelector('a[href^=\"/admin/departures?trip=\"]') !== null"), "departures link missing");
      await ctx.screenshot(`trips-editor-${width}`);
    }

    await ctx.viewport(360);
    await ctx.goto("/admin/trips?q=fayoum-wadi-el-rayan-day-use");
    await ctx.check(await ctx.evaluate("[...new Set([...document.querySelectorAll('a[href^=\"/admin/trips/\"]')].map(a=>a.getAttribute('href')).filter(h=>h!=='/admin/trips/new'))].length === 1"), "trip search did not narrow the demo list");

    await ctx.goto("/admin/trips/new");
    await ctx.check(await ctx.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "new trip form overflows at 360px");
    await ctx.check(await ctx.evaluate("document.querySelectorAll('[role=tab]').length >= 12"), "new trip bilingual fields missing");
    await ctx.screenshot("trips-new-360");

    await ctx.goto("/admin/trips");
    const firstEdit = await ctx.evaluate("[...document.querySelectorAll('a[href^=\"/admin/trips/\"]')].map(a=>a.getAttribute('href')).find(h=>h!=='/admin/trips/new')");
    await ctx.goto(firstEdit);
    await ctx.evaluate("document.querySelector('form button[type=submit]').click()");
    await ctx.wait("document.querySelector('[role=alert]')?.textContent.trim().length > 0");
    await ctx.check(await ctx.evaluate("document.querySelector('[role=alert]') !== null"), "demo trip write should show the read-only error");
    await ctx.check(ctx.consoleErrors.length === 0, `browser console errors: ${ctx.consoleErrors.join(" | ")}`);
  },
};
