/** Shared protocol guard: parsers only ever handle browsable web URLs. */
export function isHttpUrl(url: URL): boolean {
  return url.protocol === "http:" || url.protocol === "https:";
}
