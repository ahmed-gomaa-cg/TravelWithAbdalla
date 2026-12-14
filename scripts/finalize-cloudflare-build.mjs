import { access, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const functionRoot = new URL("../.cloudflare-build/.open-next/server-functions/default/", import.meta.url);
const nestedHandler = new URL(".cloudflare-build/handler.mjs", functionRoot);
const rootHandler = new URL("handler.mjs", functionRoot);

try {
  await access(nestedHandler);
} catch {
  throw new Error(`OpenNext did not generate the expected handler: ${fileURLToPath(nestedHandler)}`);
}

// OpenNext writes this re-export for monorepos. A custom buildOutputPath needs
// the same stable entrypoint expected by the generated worker template.
await writeFile(rootHandler, 'export { handler } from "./.cloudflare-build/handler.mjs";\n', "utf8");
