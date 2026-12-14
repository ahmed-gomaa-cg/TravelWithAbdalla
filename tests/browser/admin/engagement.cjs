const ownerRoutes = ["/admin/reviews", "/admin/inquiries", "/admin/reports", "/admin"];
const ownerOnly = ["/admin/inquiries", "/admin/reports", "/admin/reports/export"];

module.exports = {
  name: "admin engagement",
  async run(ctx) {
    await ctx.loginDemo("owner");
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      for (const route of ownerRoutes) {
        await ctx.goto(route);
        await ctx.wait("document.readyState==='complete'");
        await ctx.check(await ctx.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), `owner overflow on ${route} at ${width}px`);
        await ctx.screenshot(`engagement-owner-${route.split("/").filter(Boolean).join("-")}-${width}`);
      }
    }
    await ctx.goto("/admin/reviews");
    await ctx.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='إضافة تقييم');if(!b)throw Error('missing review add');b.click()})()`);
    await ctx.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='حفظ');if(!b)throw Error('missing review save');b.click()})()`);
    await ctx.wait(`document.body.textContent.includes('معاينة فقط — لم يتم حفظ أي شيء')`);
    await ctx.loginDemo("staff");
    for (const route of ownerOnly) {
      const finalUrl = await ctx.evaluate(`fetch(${JSON.stringify(route)}).then(response=>response.url)`);
      await ctx.check(new URL(finalUrl).pathname === "/admin/no-access", `staff was not blocked from ${route}: ${finalUrl}`);
    }
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      await ctx.check(await ctx.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), `staff dashboard overflow at ${width}px`);
      await ctx.screenshot(`engagement-staff-dashboard-${width}`);
    }
    await ctx.check(ctx.consoleErrors.length === 0, `browser console errors: ${ctx.consoleErrors.join(" | ")}`);
  },
};
