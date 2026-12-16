import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";

export const reporterSecretBytesMax = 4_096;

export interface ReporterSecretReadable {
  readonly read: (
    buffer: Buffer,
    offset: number,
    length: number,
    position: number,
  ) => Promise<{ readonly bytesRead: number }>;
}

export async function reporterSecretBytesRead(
  file: ReporterSecretReadable,
): Promise<Buffer | undefined> {
  const buffer = Buffer.alloc(reporterSecretBytesMax + 1);
  let held = 0;
  while (held < buffer.length) {
    const { bytesRead } = await file.read(
      buffer,
      held,
      buffer.length - held,
      held,
    );
    if (bytesRead <= 0) return buffer.subarray(0, held);
    held += bytesRead;
  }
  return undefined;
}

export async function reporterSecretBytes(
  path: string,
): Promise<Buffer | undefined> {
  let handle: FileHandle | undefined;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    if (!(await handle.stat()).isFile()) return undefined;
    return await reporterSecretBytesRead(handle);
  } catch {
    return undefined;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}
