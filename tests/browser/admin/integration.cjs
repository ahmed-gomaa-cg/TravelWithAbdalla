const routes = ["/admin", "/admin/bookings", "/admin/manifest", "/admin/trips", "/admin/departures", "/admin/catalog/destinations", "/admin/content/media", "/admin/reviews", "/admin/inquiries", "/admin/reports", "/admin/settings", "/admin/users"];
module.exports = {
  name: "shared integration",
  async run(ctx) {
    await ctx.loginDemo("owner");
    for (const width of [360, 1440]) {
      await ctx.viewport(width);
      for (const route of routes) {
        await ctx.goto(`${route}?integrationWidth=${width}`);
        await ctx.wait("document.querySelector('main h1') && document.fonts.status === 'loaded'");
        const styles = await ctx.evaluate(`(() => {
          const host = document.createElement('div');
          host.innerHTML = '<label><input class="sr-only" type="file"></label><button class="bg-navy text-white px-4 py-2">probe</button><a class="bg-navy text-white">probe</a><label class="min-h-11"><input type="checkbox" class="size-5 min-h-0 p-0"></label>';
          document.querySelector('main').append(host);
          const hidden = host.querySelector('[type=file]'), box = hidden.getBoundingClientRect();
          const colors = [...host.querySelectorAll('button,a')].map(element => getComputedStyle(element).color);
          const checkbox = host.querySelector('[type=checkbox]').getBoundingClientRect();
          const heading = parseFloat(getComputedStyle(document.querySelector('main h1')).fontSize);
          const actualHidden = [...document.querySelectorAll('input.sr-only')].every(element => {const rect = element.getBoundingClientRect(); return rect.width <= 1 && rect.height <= 1;});
          host.remove();
          return { hidden: {width: box.width, height: box.height}, colors, checkbox: {width: checkbox.width, height: checkbox.height}, heading, actualHidden, overflow: document.documentElement.scrollWidth - innerWidth };
        })()`);
        await ctx.check(styles.hidden.width <= 1 && styles.hidden.height <= 1 && styles.actualHidden, `hidden input sizing ${route} @${width}: ${JSON.stringify(styles)}`);
        await ctx.check(styles.colors.every((color) => color === "rgb(255, 255, 255)"), `utility button/link colors ${route} @${width}: ${JSON.stringify(styles)}`);
        await ctx.check(styles.heading <= 28, `oversized page title ${route} @${width}: ${styles.heading}`);
        await ctx.check(styles.checkbox.width === 20 && styles.checkbox.height === 20, `shared checkbox sizing ${route}: ${JSON.stringify(styles.checkbox)}`);
        await ctx.check(styles.overflow <= 1, `overflow ${route} @${width}: ${styles.overflow}`);
        await ctx.screenshot(`integration-${route.split('/').filter(Boolean).join('-')}-${width}`);
      }
    }
    await ctx.check(ctx.consoleErrors.length === 0, `console errors: ${ctx.consoleErrors.join(' | ')}`);
  },
};
