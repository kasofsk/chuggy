import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  closeSync,
  constants,
  mkdirSync,
  mkdtempSync,
  openSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

import {
  reporterSecretBytes,
  reporterSecretBytesMax,
  reporterSecretBytesRead,
  type ReporterSecretReadable,
} from "../../src/adapters/reporters/secretFile.ts";

function directory(t: TestContext): string {
  const made = mkdtempSync(join(tmpdir(), "chuggy-secret-file-"));
  t.after(() => {
    rmSync(made, { recursive: true, force: true });
  });
  return made;
}

function fileHolding(t: TestContext, held: string | Uint8Array): string {
  const path = join(directory(t), "token");
  writeFileSync(path, held);
  return path;
}

const waitedAfterMs = 5_000;

async function within<Answer>(
  read: Promise<Answer>,
): Promise<Answer | "waited"> {
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<"waited">((resolve) => {
    timer = setTimeout(() => {
      resolve("waited");
    }, waitedAfterMs);
  });
  try {
    return await Promise.race([read, waited]);
  } finally {
    clearTimeout(timer);
  }
}

function released(pipe: string): void {
  let writing: number;
  try {
    writing = openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK);
  } catch {
    return;
  }
  closeSync(writing);
}

test("a regular file is read as the bytes it holds, none trimmed and none decoded", async (t) => {
  const written = Buffer.from([
    0x20, 0x09, 0x73, 0x00, 0xff, 0xc3, 0xa0, 0x0d, 0x0a,
  ]);
  assert.deepEqual(await reporterSecretBytes(fileHolding(t, written)), written);
});

test("a file is read to the bound and is nothing past it", async (t) => {
  const atBound = Buffer.alloc(reporterSecretBytesMax, "s");
  assert.deepEqual(await reporterSecretBytes(fileHolding(t, atBound)), atBound);
  assert.equal(
    await reporterSecretBytes(
      fileHolding(t, Buffer.alloc(reporterSecretBytesMax + 1, "s")),
    ),
    undefined,
  );
});

function fileBringing(
  written: Buffer,
  bytesMax: number,
  asked: number[],
): ReporterSecretReadable {
  return {
    read: (buffer, offset, length, position) => {
      asked.push(position);
      const until = Math.min(
        position + Math.min(length, bytesMax),
        written.length,
      );
      const bytesRead =
        position < until ? written.copy(buffer, offset, position, until) : 0;
      return Promise.resolve({ bytesRead });
    },
  };
}

function bytesOf(length: number): Buffer {
  return Buffer.from(Array.from({ length }, (_, index) => index % 251));
}

test("a file whose reads come back short is read to its end, each read taking up where the last stopped", async () => {
  const written = bytesOf(10);
  const asked: number[] = [];
  assert.deepEqual(
    await reporterSecretBytesRead(fileBringing(written, 4, asked)),
    written,
  );
  assert.deepEqual(asked, [0, 4, 8, 10]);
  for (const bytesMax of [
    1,
    reporterSecretBytesMax - 1,
    reporterSecretBytesMax,
  ])
    assert.deepEqual(
      await reporterSecretBytesRead(
        fileBringing(bytesOf(reporterSecretBytesMax), bytesMax, []),
      ),
      bytesOf(reporterSecretBytesMax),
      `a file at the bound, ${String(bytesMax)} bytes a read`,
    );
  assert.deepEqual(
    await reporterSecretBytesRead(fileBringing(Buffer.alloc(0), 4, [])),
    Buffer.alloc(0),
    "a file holding nothing",
  );
});

test("a file past the bound is nothing however its reads come back, and never its beginning", async () => {
  for (const past of [1, 2, reporterSecretBytesMax])
    for (const bytesMax of [
      1,
      reporterSecretBytesMax - 1,
      reporterSecretBytesMax,
      reporterSecretBytesMax + 1,
    ]) {
      const asked: number[] = [];
      assert.equal(
        await reporterSecretBytesRead(
          fileBringing(bytesOf(reporterSecretBytesMax + past), bytesMax, asked),
        ),
        undefined,
        `${String(past)} past the bound, ${String(bytesMax)} bytes a read`,
      );
      assert.ok(
        asked.length <= reporterSecretBytesMax + 1,
        "no more reads than bytes the buffer holds",
      );
    }
});

test("a path that names no file is nothing", async (t) => {
  const root = directory(t);
  const file = fileHolding(t, "held");
  for (const path of [join(root, "absent"), join(file, "under"), ""])
    assert.equal(await reporterSecretBytes(path), undefined, path);
});

test("what is not a regular file is nothing, and is not waited for", async (t) => {
  const root = directory(t);
  const pipe = join(root, "pipe");
  execFileSync("mkfifo", [pipe]);
  const socket = join(root, "socket");
  const server = createServer();
  await new Promise<void>((resolve) => {
    server.listen(socket, resolve);
  });
  t.after(() => {
    server.close();
  });

  try {
    assert.equal(
      await within(reporterSecretBytes(pipe)),
      undefined,
      "a pipe nobody writes to",
    );
  } finally {
    released(pipe);
  }
  for (const [path, why] of [
    [socket, "a socket"],
    [root, "a directory"],
    ["/dev/null", "a device holding nothing"],
    ["/dev/zero", "a device holding no end of bytes"],
  ] as const)
    assert.equal(await reporterSecretBytes(path), undefined, why);
  assert.deepEqual(
    await reporterSecretBytes(fileHolding(t, "")),
    Buffer.alloc(0),
    "an empty file is no bytes, where a device holding nothing is nothing",
  );
});

test("a link is followed to the file it names, so a mounted secret swapped by its link is read anew", async (t) => {
  const mount = directory(t);
  for (const version of ["first", "second"]) {
    mkdirSync(join(mount, `..${version}`));
    writeFileSync(join(mount, `..${version}`, "token"), version);
  }
  symlinkSync("..first", join(mount, "..data"));
  symlinkSync(join("..data", "token"), join(mount, "token"));
  const path = join(mount, "token");
  assert.deepEqual(await reporterSecretBytes(path), Buffer.from("first"));

  symlinkSync("..second", join(mount, "..data.next"));
  renameSync(join(mount, "..data.next"), join(mount, "..data"));
  assert.deepEqual(await reporterSecretBytes(path), Buffer.from("second"));

  rmSync(join(mount, "..second"), { recursive: true });
  assert.equal(await reporterSecretBytes(path), undefined, "a link to nothing");
});
