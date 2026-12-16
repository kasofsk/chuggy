export interface AccessTokenSource {
  token(signal: AbortSignal): Promise<string>;

  invalidate(refused: string): void;
}

export function checkedBearerToken(value: string): string {
  if (value.length === 0 || /[\r\n]/u.test(value))
    throw new RangeError("bearer token is empty or malformed");
  return value;
}

function accessTokenAbortable(
  read: () => Promise<string>,
  signal: AbortSignal,
): Promise<string> {
  const reason = (): Error =>
    signal.reason instanceof Error
      ? signal.reason
      : new Error("access token read aborted");
  if (signal.aborted) return Promise.reject(reason());
  const started = read();
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      reject(reason());
    };
    signal.addEventListener("abort", abort, { once: true });
    void started.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (failure: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(
          failure instanceof Error
            ? failure
            : new Error("access token read failed"),
        );
      },
    );
  });
}

export function presentedAccessToken(
  source: AccessTokenSource,
  signal: AbortSignal,
): Promise<string> {
  return accessTokenAbortable(() => source.token(signal), signal).then(
    checkedBearerToken,
  );
}
