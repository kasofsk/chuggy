import { z } from "zod";

export const signInStorePlatforms = ["linux", "darwin"] as const;

export type SignInStorePlatform = (typeof signInStorePlatforms)[number];

export interface SignInStoreSurroundings {
  readonly home: string;
  readonly configHome: string | undefined;
}

export function signInStoreDirectory(
  surroundings: SignInStoreSurroundings,
): string {
  const { home, configHome } = surroundings;
  const config =
    configHome !== undefined && configHome.startsWith("/")
      ? configHome.replace(/\/+$/u, "")
      : `${home.replace(/\/+$/u, "")}/.config`;
  return `${config}/chuggy/sign-ins`;
}

export function signInStoreFileName(origin: string): string {
  return encodeURIComponent(origin);
}

export function signInStoreText(token: string): string {
  return `${token}\n`;
}

const signInStoreTokenPattern = /^[\x21-\x7e]{1,8192}$/u;

export function signInStoreTokenRead(text: string): string | undefined {
  const token = text.endsWith("\n") ? text.slice(0, -1) : text;
  return signInStoreTokenPattern.test(token) ? token : undefined;
}

export function signInStoreAccessName(origin: string): string {
  return `${signInStoreFileName(origin)}+access`;
}

export function signInStoreEndedName(origin: string): string {
  return `${signInStoreFileName(origin)}+ended`;
}

export const signInStoreAccessDigest = "sha256";

export interface SignInStoreAccessToken {
  readonly accessToken: string;
  readonly expiresAtMs: number;
}

export interface SignInStoreAccess extends SignInStoreAccessToken {
  readonly renewalDigest: string;
}

const signInStoreAccessSchema = z.strictObject({
  accessToken: z.string().regex(signInStoreTokenPattern),
  expiresAtMs: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  renewalDigest: z.string().regex(/^[0-9a-f]{64}$/u),
});

function signInStoreRecordRead<T>(
  schema: z.ZodType<T>,
  text: string,
): T | undefined {
  if (!text.endsWith("\n")) return undefined;
  try {
    const read = schema.safeParse(JSON.parse(text.slice(0, -1)));
    return read.success ? read.data : undefined;
  } catch {
    return undefined;
  }
}

export function signInStoreAccessText(access: SignInStoreAccess): string {
  return `${JSON.stringify(signInStoreAccessSchema.parse(access))}\n`;
}

export function signInStoreAccessRead(
  text: string,
  renewalDigest: string,
): SignInStoreAccessToken | undefined {
  const read = signInStoreRecordRead(signInStoreAccessSchema, text);
  return read?.renewalDigest === renewalDigest
    ? { accessToken: read.accessToken, expiresAtMs: read.expiresAtMs }
    : undefined;
}

export const signInStoreEndedErrorCharsMax = 64;

export const signInStoreEndedDescriptionCharsMax = 1_024;

export interface SignInStoreEnded {
  readonly endedAtMs: number;
  readonly error: string;
  readonly errorDescription?: string | undefined;
}

const signInStoreEndedCharacters = /[\x20\x21\x23-\x5b\x5d-\x7e]/u.source;

const signInStoreEndedSchema = z.strictObject({
  endedAtMs: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  error: z
    .string()
    .regex(
      new RegExp(
        `^${signInStoreEndedCharacters}{0,${String(signInStoreEndedErrorCharsMax)}}$`,
        "u",
      ),
    ),
  errorDescription: z
    .string()
    .regex(
      new RegExp(
        `^${signInStoreEndedCharacters}{0,${String(signInStoreEndedDescriptionCharsMax)}}$`,
        "u",
      ),
    )
    .optional(),
});

function signInStoreEndedFitted(text: string, charsMax: number): string {
  return text
    .replace(new RegExp(`(?!${signInStoreEndedCharacters}).`, "gsu"), "")
    .slice(0, charsMax);
}

export function signInStoreEndedText(ended: SignInStoreEnded): string {
  const { endedAtMs, error, errorDescription } = ended;
  return `${JSON.stringify(
    signInStoreEndedSchema.parse({
      endedAtMs,
      error: signInStoreEndedFitted(error, signInStoreEndedErrorCharsMax),
      ...(errorDescription === undefined
        ? {}
        : {
            errorDescription: signInStoreEndedFitted(
              errorDescription,
              signInStoreEndedDescriptionCharsMax,
            ),
          }),
    }),
  )}\n`;
}

export function signInStoreEndedRead(
  text: string,
): SignInStoreEnded | undefined {
  return signInStoreRecordRead(signInStoreEndedSchema, text);
}

const signInStoreDraftSuffix = ".draft";

export function signInStoreDraftName(name: string, pid: number): string {
  return `${name}.${String(pid)}${signInStoreDraftSuffix}`;
}

export function signInStoreDraftOf(name: string): string | undefined {
  const file = /^(.+)\.[0-9]+\.draft$/u.exec(name)?.[1];
  return file === signInStoreLockName ? undefined : file;
}

export const signInStoreLockName = "lock";

export const signInStoreLockFree = "free";

export const signInStoreLockSecsMax = 300;

export function signInStoreLockWord(pid: number, takenAtMs: number): string {
  return `${String(pid)}.${String(Math.floor(takenAtMs))}`;
}

export interface SignInStoreLockHolder {
  readonly pid: number;
  readonly takenAtMs: number;
}

export function signInStoreLockHolder(
  word: string,
): SignInStoreLockHolder | undefined {
  const read = /^([1-9]\d{0,14})\.(\d{1,15})$/u.exec(word);
  return read === null
    ? undefined
    : { pid: Number(read[1]), takenAtMs: Number(read[2]) };
}

export function signInStoreLockStale(
  word: string,
  nowMs: number,
  alive: (pid: number) => boolean,
): boolean {
  const held = signInStoreLockHolder(word);
  if (held === undefined) return true;
  if (nowMs - held.takenAtMs > signInStoreLockSecsMax * 1_000) return true;
  return !alive(held.pid);
}
