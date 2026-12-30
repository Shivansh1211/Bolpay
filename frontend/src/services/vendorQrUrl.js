export function buildVendorQrUrl(origin, slug) {
  return new URL(`/v/${encodeURIComponent(slug)}`, origin).href;
}
