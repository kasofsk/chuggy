export function httpsUrl(address: string): URL | undefined {
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    return undefined;
  }
  return parsed.protocol === "https:" ? parsed : undefined;
}
