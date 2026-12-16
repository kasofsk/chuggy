export async function boundedResponseBytes(
  response: Response,
  bytesMax: number,
  readsMax: number,
): Promise<Uint8Array> {
  const declared = response.headers.get("content-length");
  if (declared !== null && Number(declared) > bytesMax) {
    await response.body?.cancel();
    throw new RangeError("HTTP response exceeds its byte bound");
  }
  if (response.body === null) return new Uint8Array();
  const reader: ReadableStreamDefaultReader<Uint8Array> =
    response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  let reads = 0;
  try {
    while (true) {
      const read = await reader.read();
      if (read.done) break;
      reads += 1;
      if (reads > readsMax) {
        await reader.cancel();
        throw new RangeError("HTTP response exceeds its read bound");
      }
      length += read.value.byteLength;
      if (length > bytesMax) {
        await reader.cancel();
        throw new RangeError("HTTP response exceeds its byte bound");
      }
      chunks.push(read.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
