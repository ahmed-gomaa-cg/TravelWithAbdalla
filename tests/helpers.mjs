import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

export const root = fileURLToPath(new URL("../", import.meta.url));

export function read(relativePath) {
  return readFileSync(join(root, relativePath), "utf8").replaceAll("\r\n", "\n");
}

export function readJson(relativePath) {
  return JSON.parse(read(relativePath));
}

/** Recursively lists files under the given project-relative directories (skips build output). */
export function listFiles(dirs, extensions) {
  const out = [];
  const skip = new Set(["node_modules", ".next", ".git"]);
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (skip.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (extensions.some((ext) => name.endsWith(ext))) out.push(relative(root, full).replaceAll("\\", "/"));
    }
  };
  for (const dir of dirs) walk(join(root, dir));
  return out.sort();
}
