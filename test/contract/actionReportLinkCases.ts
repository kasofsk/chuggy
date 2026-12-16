const approaches = ["/", "\\", "?", "#", "@", ":", "a", ".", "%", "[", "]"];

const endings = ["u@h/", "u:p@h", "h/", "h", "h\\p@q/", "h?p@q", "h#p@q"];

const approachesMax = 3;

function written(prefix: string, further: number): readonly string[] {
  return [
    ...endings.map((ending) => `https://${prefix}${ending}`),
    ...(further === 0
      ? []
      : approaches.flatMap((next) => written(prefix + next, further - 1))),
  ];
}

const visible = Array.from({ length: 0x7e - 0x21 + 1 }, (_, index) =>
  String.fromCharCode(0x21 + index),
);

const hostsReadSpecially = [
  "[::1]",
  "[::ffff:10.0.0.1]:8443",
  "0x7f.1",
  "10.0.0.1",
  "%68",
  "h%2Dh",
  "xn--h-1ga",
  "h.",
  "h:8443",
  "H.Example.TEST",
];

const spelled: readonly string[] = [
  ...visible.flatMap((char) => [
    `https://${char}h/`,
    `https://h${char}h/`,
    `https://h${char}/`,
    `https://h${char}`,
  ]),
  ...hostsReadSpecially.flatMap((host) => [
    `https://${host}`,
    `https://${host}/run`,
  ]),
];

export const linksWrittenEveryWay: readonly string[] = [
  ...written("", approachesMax),
  ...spelled,
];

export function linkCredentialRead(link: string): boolean | undefined {
  try {
    const read = new URL(link);
    return read.username !== "" || read.password !== "";
  } catch {
    return undefined;
  }
}
