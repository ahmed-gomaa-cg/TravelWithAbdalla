export function isDestinationCoverUrl(value: string, supabaseUrl: string | undefined): boolean {
  if (!supabaseUrl || /[\s\\]|%2f|%5c/i.test(value)) return false;
  try {
    const configured = new URL(supabaseUrl);
    const cover = new URL(value);
    return configured.protocol === "https:"
      && cover.protocol === "https:"
      && !cover.username
      && !cover.password
      && cover.origin === configured.origin
      && /^\/storage\/v1\/object\/public\/public-media\/destinations\/[A-Za-z0-9_.-]+$/.test(cover.pathname);
  } catch {
    return false;
  }
}
