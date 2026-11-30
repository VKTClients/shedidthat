export function isSoldOutOceanCurl(serviceName?: string | null, hairOptionName?: string | null) {
  const service = serviceName?.trim().toLowerCase() || "";
  const oceanCurlsService = service.match(/^ocean curls?(?:\s+(.+))?$/);
  const colour = hairOptionName?.trim().toLowerCase() || oceanCurlsService?.[1];

  return oceanCurlsService !== null && (colour === "blondie" || colour === "ginger");
}
