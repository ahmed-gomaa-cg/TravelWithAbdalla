// Next.js resolves "server-only" internally (it fails the build when a client bundle imports a
// module that imports it), so the npm package is not a dependency. This declaration only
// satisfies TypeScript.
declare module "server-only";
