// Gateway URLs match with or without a trailing slash.
export const sameGateway = (a: string, b: string) => trimSlash(a) === trimSlash(b);

// The name cc's settings give the gateway, else its URL's host.
export function gatewayName(
  url: string,
  names: readonly { readonly url: string; readonly name: string | null }[],
): string {
  return names.find((g) => sameGateway(g.url, url))?.name ?? urlHost(url);
}

const trimSlash = (url: string) => url.trim().replace(/\/+$/, "");

function urlHost(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}
