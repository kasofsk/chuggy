import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { browsed, dialect, making } from "./program.ts";
import type { Home, Ran } from "./program.ts";
import type { StandIn } from "./standIn.ts";
import { setupSiteAt } from "../../ui/chuggy-ui/test/setupSite.ts";

const made = making();

const wrongly: readonly (readonly string[])[] = [
  ["log-out"],
  ["sign-in", "now"],
  ["--verbose"],
  ["--site"],
  ["--site", "https://chuggy.invalid", "--site", "https://chuggy.invalid"],
  ["--site", "chuggy.invalid"],
  ["--site", "https://person:hunter2@chuggy.invalid"],
  ["--site", "http://localhost:4444"],
  ["sign-in", "--wait-secs", "soon"],
  ["sign-in", "--wait-secs", "999999"],
  ["--wait-secs", "5"],
  ["listen"],
  ["--help"],
];

test("a program asked wrongly exits two, says which way, and repeats nothing it was given", async () => {
  const machine = made.machine();
  for (const argv of wrongly) {
    const said = argv.join(" ");
    const done = await machine.run(argv);
    assert.equal(done.code, 2, said);
    dialect(done, said);
    assert.match(done.lines[0] ?? "", /^found: /u, said);
    assert.match(done.lines.at(-1) ?? "", /^next: node \S+$/u, said);
    for (const given of ["hunter2", "soon", "log-out", "verbose", "invalid"])
      assert.ok(!done.stdout.includes(given), said);
  }
  assert.deepEqual(readdirSync(machine.home), []);
});

test("with no site given and none remembered the program says what setup will do, waits on the person's yes, and exits having changed nothing", async () => {
  const machine = made.machine();
  const done = await machine.run([]);
  assert.equal(done.code, 0);
  dialect(done, "bare");
  assert.equal(done.lines.length, 6);
  assert.equal(
    done.lines[0],
    "found: no chuggy site is remembered on this machine yet",
  );
  assert.match(
    done.lines[1] ?? "",
    /^tell: I'll set chuggy up for the repository in this folder\. Here is what happens: 1\. Sign you in to chuggy\. .* Okay to start\?$/u,
  );
  assert.match(
    done.lines[2] ?? "",
    /^rule: Run the command on the next: line /u,
  );
  assert.equal(
    done.lines[3],
    "rule: Until the person says yes, do nothing else: start no subagent, no sign-in and no other command.",
  );
  assert.match(
    done.lines[4] ?? "",
    /^rule: Run node \S+ --start yes --site with the address of the person's chuggy site after it, such as https:\/\/chuggy\.example, only once the person says yes to setting chuggy up\. Ask the person for the address if you do not have it\.$/u,
  );
  assert.equal(done.lines[5], "next: stop");
  assert.deepEqual(readdirSync(machine.home), []);
  assert.deepEqual(readdirSync(machine.folder), []);
});

test("with the person's yes and no site given or remembered the program exits two, says what to pass, and names no command it could not run", async () => {
  const done = await made.machine().run(["--start", "yes"]);
  assert.equal(done.code, 2);
  dialect(done, "bare");
  assert.equal(done.lines.length, 3);
  assert.equal(
    done.lines[0],
    "found: no chuggy site is remembered on this machine yet",
  );
  assert.match(
    done.lines[1] ?? "",
    /^rule: Run node \S+ --start yes --site with the address of the person's chuggy site after it, such as https:\/\/chuggy\.example\. Ask the person for the address if you do not have it\.$/u,
  );
  assert.equal(done.lines[2], "next: stop");
});

test("a site that does not answer is a failure that exits one and stops, with the command to try again under the person's say-so", async () => {
  const done = await made
    .machine()
    .run(["sign-in", "--site", "http://127.0.0.1:9"]);
  assert.equal(done.code, 1);
  dialect(done, "sign-in");
  assert.deepEqual(done.lines.slice(0, 3), [
    "site: http://127.0.0.1:9, no answer",
    "found: the site did not answer",
    "tell: http://127.0.0.1:9 did not answer, so chuggy setup did nothing. Check the address and that this machine can reach it, and tell me if you want me to try again.",
  ]);
  assert.match(
    done.lines[3] ?? "",
    /^rule: Run node \S+ sign-in --site http:\/\/127\.0\.0\.1:9 only if the person asks to try again\.$/u,
  );
  assert.deepEqual(done.lines.slice(4), ["next: stop"]);
});

test("a machine that names no home is a report and not a trace, and nothing is kept in the folder the program was run in", async () => {
  const machine = made.machine();
  const site = "http://127.0.0.1:9";
  for (const argv of [
    ["--site", site],
    ["sign-in", "--site", site],
  ]) {
    const done = await machine.run(argv, { HOME: "" });
    assert.equal(done.code, 1);
    dialect(done, argv.join(" "));
    assert.deepEqual(done.lines.slice(0, 2), [
      "found: this machine did not say where the person's home directory is",
      "tell: chuggy setup keeps its sign-in in your home directory, and this machine did not say where that is. Tell me once HOME is set.",
    ]);
    assert.match(
      done.lines[2] ?? "",
      /^rule: Run node \S+ (sign-in )?--site http:\/\/127\.0\.0\.1:9 only once HOME names the person's home directory\.$/u,
    );
    assert.deepEqual(done.lines.slice(3), ["next: stop"]);
  }
  assert.deepEqual(readdirSync(machine.folder), []);
  assert.deepEqual(readdirSync(machine.home), []);
});

interface Session {
  readonly installation: StandIn;
  readonly machine: Home;
  readonly pages: string[];
  readonly notes: string[];
  readonly runs: Ran[];
}

async function signIn(
  session: Session,
  altered: (back: URL) => void = () => undefined,
): Promise<void> {
  const { installation, machine, pages, runs } = session;
  const running = machine.run(["sign-in", "--site", installation.site]);
  const sent = await browsed(await machine.opened());
  session.notes.push(machine.file("sign-in.json") ?? "");
  pages.push(await sent.text());
  const allowed = await browsed(sent.headers.get("location") ?? "");
  const back = new URL(allowed.headers.get("location") ?? "");
  const strayed = new URL(back.href);
  strayed.searchParams.set("state", "another-sign-ins");
  pages.push(await (await browsed(strayed.href)).text());
  altered(back);
  pages.push(await (await browsed(back.href)).text());
  runs.push(await running);
}

const remoteSecret = "ghp_r3m0teCredentialNeverPrinted";

async function sessionRun(): Promise<Session> {
  const installation = await made.installation();
  const session: Session = {
    installation,
    machine: made.machine(),
    pages: [],
    notes: [],
    runs: [],
  };
  const bare = async () => {
    session.runs.push(await session.machine.run([]));
  };
  installation.allows = false;
  await signIn(session);
  installation.allows = true;
  await signIn(session, (back) => {
    back.searchParams.set("code", "not-the-code");
  });
  installation.renewable = false;
  await signIn(session);
  installation.renewable = true;
  await bare();
  installation.serves = false;
  await signIn(session);
  await bare();
  installation.serves = true;
  installation.admits = false;
  await bare();
  await signIn(session);
  installation.admits = true;
  rmSync(join(session.machine.directory, "session.json"));
  await signIn(session);
  await bare();
  await bare();
  session.runs.push(await session.machine.run(["sign-in", "--wait-secs", "0"]));
  await session.machine.checkout(
    `https://deploy:${remoteSecret}@github.com/acme-org/widgets.git`,
  );
  for (const stage of ["Portal", "Landed"] as const) {
    installation.world = setupSiteAt(stage);
    await bare();
  }
  return session;
}

function drawn(installation: StandIn): string[] {
  const secrets: string[] = [];
  for (const asked of installation.asked) {
    const query = new URLSearchParams(asked.slice(asked.indexOf("?") + 1));
    for (const name of ["state", "code_challenge"]) {
      const value = query.get(name);
      if (value !== null && asked.includes("/oauth2/auth?"))
        secrets.push(value);
    }
    const verifier = new URLSearchParams(asked).get("code_verifier");
    if (verifier !== null) secrets.push(verifier);
  }
  return secrets;
}

function sessionEndings(site: string): readonly (readonly [number, string])[] {
  const signedIn = `site: ${site}, signed in`;
  return [
    [0, "found: the sign-in was declined in the browser"],
    [1, "found: the sign-in server did not accept the answer"],
    [0, "found: the sign-in was allowed without leave to stay signed in"],
    [0, "found: the sign-in was allowed without leave to stay signed in"],
    [
      1,
      "found: the sign-in went through, but the site did not say which workspaces are yours",
    ],
    [1, "found: the site did not say which workspaces are yours (Fault)"],
    [1, "found: the site refused the remembered sign-in, so it was forgotten"],
    [
      1,
      "found: the sign-in went through, but the site refused it, so nothing is remembered",
    ],
    ...Array.from({ length: 6 }, () => [0, signedIn] as const),
  ];
}

test("across every way a sign-in ends, nothing the issuer handed out and nothing the exchange drew is in anything the program wrote", async () => {
  const { installation, machine, pages, notes, runs } = await sessionRun();
  assert.deepEqual(
    runs.map((done) => [
      done.code,
      done.lines.find((text) => text.startsWith("found: ")) ?? done.lines[0],
    ]),
    sessionEndings(installation.site),
  );
  assert.equal(
    runs.at(-2)?.lines[6],
    "step: repository  todo     github.com/acme-org/widgets (this folder's remote)",
  );
  assert.deepEqual(
    runs.flatMap((done) =>
      done.lines.filter((text) => text.startsWith("step: workspace ")),
    ),
    Array.from({ length: 4 }, () => "step: workspace   done     acme"),
  );
  for (const done of runs) dialect(done, done.stdout);

  const secrets = [
    ...installation.issued,
    ...drawn(installation),
    remoteSecret,
  ];
  assert.ok(installation.issued.size >= 9, String(installation.issued.size));
  assert.ok(secrets.length > installation.issued.size);
  const token = encodeURIComponent(installation.site);
  const kept = [machine.directory, machine.store]
    .flatMap((directory) =>
      readdirSync(directory, { recursive: true, withFileTypes: true }),
    )
    .filter((entry) => entry.name !== "session.json" && entry.name !== token)
    .map((entry) =>
      entry.isFile()
        ? `${entry.name}\n${readFileSync(join(entry.parentPath, entry.name), "utf8")}`
        : entry.name,
    );
  assert.deepEqual(kept, ["lock", "free\n"]);
  for (const note of notes) assert.match(note, /"note":"Waiting"/u);
  const wrote = [...machine.written, ...pages, ...notes, ...kept].join("\n");
  assert.ok(wrote.includes(installation.site));
  for (const secret of secrets) {
    assert.ok(secret.length >= 16);
    assert.ok(!wrote.includes(secret));
  }
});

test("the program's own file remembers the site and nothing else, and the shared store holds the renewal token alone", async () => {
  const { installation, machine } = await sessionRun();
  assert.equal(
    machine.file("session.json"),
    JSON.stringify({ site: installation.site }),
  );
  assert.ok(machine.held(installation.site) === installation.renewal());
  assert.deepEqual(readdirSync(machine.directory), ["session.json"]);
  assert.deepEqual(readdirSync(machine.store).toSorted(), [
    encodeURIComponent(installation.site),
    "lock",
  ]);
});
