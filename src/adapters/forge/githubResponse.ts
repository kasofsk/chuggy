export async function githubResponseTextOf(
  response: Response,
  bytesMax: number,
  what: string,
): Promise<string> {
  const declared = response.headers.get("content-length");
  if (declared !== null && Number(declared) > bytesMax) {
    await response.body?.cancel().catch(() => undefined);
    throw new RangeError(`${what}: a response declares too many bytes`);
  }
  if (response.body === null)
    throw new TypeError(`${what}: a response carried no body`);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = response.body.getReader();
  let text = "";
  let bytes = 0;
  for (let chunks = 0; chunks <= bytesMax; chunks += 1) {
    const read = await reader.read();
    if (read.done) return text + decoder.decode();
    const chunk = read.value as Uint8Array;
    bytes += chunk.byteLength;
    if (bytes > bytesMax) break;
    text += decoder.decode(chunk, { stream: true });
  }
  await reader.cancel();
  throw new RangeError(`${what}: a response passed its byte bound`);
}
