import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Keep Cloudflare output separate from the ordinary `.next` directory so a
// worker build cannot disturb a running `next dev` process.
const config = defineCloudflareConfig();
config.buildOutputPath = ".cloudflare-build";
config.buildCommand = "node scripts/build-cloudflare-next.mjs";

// The test deployment does not need persistent ISR. Keeping the default dummy
// cache avoids provisioning R2 and its separate operation quotas.
export default config;
