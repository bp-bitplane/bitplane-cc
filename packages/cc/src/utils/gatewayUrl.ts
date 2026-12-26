// Gateway URLs match with or without a trailing slash.
export const sameGateway = (a: string, b: string) => trimSlash(a) === trimSlash(b);

const trimSlash = (url: string) => url.trim().replace(/\/+$/, "");
