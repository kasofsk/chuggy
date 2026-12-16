// The graph half of house rule 2, and the layering boundary each source
// directory has as it arrives.
//
// WHY REACHABILITY AND NOT IMPORTS. A per-file import check passes on a path
// helper inside the domain that imports a filesystem module, because that
// helper is not a decider; the decider that calls it is clean by the same
// check, and the invariant is broken anyway. `reachable` rules ask whether a
// path exists through the module graph, which is the shape house rule 2 is
// actually stated in — transitively, by any path.
//
// EVERY RULE HERE JUDGES A DIRECTORY THAT EXISTS, and that is a rule about
// this file rather than an accident of what has been built. A forbidden rule
// naming a directory the tree has not got is inert — it can never fire, so it
// has never been shown to fire — and it also makes this file claim a path the
// tree does not have, which `check-paths.sh` rejects and offers no way to
// suppress. So each layer's boundary lands in the commit that lands the layer,
// which is what "the graph rule lands in the same commit as the folder split"
// means read one folder at a time. Every directory the tree has now has its
// rule here, so this file is the whole boundary and there is no second place
// holding rows. A layer argued for before it exists owes its rule name to the
// design doc arguing it, and collects the rule here in the commit that builds
// the directory.
//
// Every rule below is proved to bite against a fixture tree carrying its
// violation, in `.chug/tasks/check-boundaries.test.sh`. An unverified control
// is worse than none, and a boundary rule that has never rejected anything is
// exactly that.

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "domain-is-pure",
      comment:
        "house rule 2: src/domain/ reaches no I/O and no ambient capability, " +
        'transitively, by any path in the module graph. Stated as "reaches ' +
        'nothing outside itself", which is the stronger claim and the simpler ' +
        "one: it subsumes the zero-runtime-dependency target, because a " +
        "package is a module outside src/domain/ like any other, and it needs " +
        "no list of forbidden platform modules to be kept current.",
      severity: "error",
      from: { path: "^src/domain/" },
      to: {
        reachable: true,
        path: "^(?!src/domain/)",
      },
    },
    {
      name: "contract-reaches-only-zod",
      comment:
        "src/contract/ is the one public HTTP contract, and the server and " +
        "the browser both import it: a module it reaches is a module a " +
        "bundle must carry and a browser must run. So it reaches nothing " +
        "outside itself but the parser library, transitively, by any path — " +
        "no platform module, no framework, and nothing from the layers that " +
        "own the server. NOT STATED AS REACHABILITY, and alone here in that: " +
        "this rule's `to` is the complement of its `from`, so every path out " +
        "of src/contract/ has a first edge that already violates it and a " +
        "relay is caught as the module outside the directory that it is. The " +
        "flag would be unfalsifiable rather than merely redundant — no " +
        "fixture could redden its absence — and check-boundaries.test.sh " +
        "requires a rule carrying it to have one. The rules above take it " +
        "because their `to` names a directory rather than everything else, " +
        "which is what leaves a relay belonging to neither of them invisible " +
        "to a per-import check. The direction is one-way and no rule here " +
        "says so: the layers may read the contract, and a cycle is what " +
        "would make that unanswerable, which no-circular-dependency already " +
        "forbids. The parser's exemption is not anchored at the path root " +
        "because a fixture tree reaches its node_modules through a symlink " +
        "and resolves the same package to a path outside itself.",
      severity: "error",
      from: { path: "^src/contract/" },
      to: {
        path: "^(?!src/contract/)",
        pathNot: "(^|/)node_modules/zod/",
      },
    },
    {
      name: "actor-sees-domain-only",
      comment:
        "The actor is the journaled decision layer: it reads the domain and " +
        "nothing else, transitively, by any path in the module graph. What " +
        "that buys is the crash-seam demonstration — every actor step is a " +
        "pure function of its state and picks, so crashing at every " +
        "observable seam is exhaustive. This rule is the graph half of that " +
        "and the ambient half is `eslint.config.js`, because a step that " +
        "reads a clock takes no path anywhere for a graph rule to find.",
      severity: "error",
      from: { path: "^src/actor/" },
      to: {
        reachable: true,
        path: "^(?!src/(domain|actor)/)",
      },
    },
    {
      name: "interpreter-constructs-no-adapter",
      comment:
        "The interpreter declares the ports and never picks who answers them: " +
        "an adapter reached from here is a deployment choice inside the layer " +
        "that must not have one, and it is also the edge that would let a " +
        "second fabric change the core. Stated as reachability rather than as " +
        "an import, because the shape that breaks it is a relay — a module " +
        "belonging to neither directory that one imports and the other " +
        "answers, which is what the domain and the actor are each already " +
        "forbidden to be.",
      severity: "error",
      from: { path: "^src/interpreter/" },
      to: { reachable: true, path: "^src/adapters/" },
    },
    {
      name: "no-adapter-sees-another",
      comment:
        "Two adapters that need each other are either one adapter or a " +
        "coordination belonging above both, and the second is the executor's " +
        "job. Reachability again, and for the same reason: the interesting " +
        "violation is a shared helper between two stubs rather than one stub " +
        "importing another by name. The capture group is what lets a rule " +
        "over a directory exclude the adapter it started from, and the " +
        "segment anchor is what keeps that exclusion inside it: an adapter " +
        "is a directory as readily as a file, and an unanchored name excuses " +
        "every sibling it is a prefix of.",
      severity: "error",
      from: { path: "^src/adapters/([^/]+)" },
      to: {
        reachable: true,
        path: "^src/adapters/",
        pathNot: "^src/adapters/$1(/|$)",
      },
    },
    {
      name: "pool-plane-mints-no-credential",
      comment:
        "The plane a runner polls is the least-trusted outward-facing " +
        "process this tree runs, and the one privilege it must never hold is " +
        "the issuer's client registration: a runner that took that process " +
        "could mint itself a second client and be some other member's runner. " +
        "So the root that composes it may not reach the admin adapter at " +
        "all — reachability rather than an import, because the shape that " +
        "breaks it is a shared composition helper that names the admin " +
        "address for both roots. Registration is the API's, and that is " +
        "another root.",
      severity: "error",
      from: { path: "^src/roots/poolPlane[.]ts$" },
      to: { reachable: true, path: "^src/adapters/hydra/" },
    },
    {
      name: "access-plane-reaches-only-its-link-and-name-stores",
      comment:
        "The access plane answers who holds what from the authority and from " +
        "nothing else: every role it lists or changes is a tuple there. Its " +
        "database keeps invite links, which are not roles until redeemed and " +
        "then are tuples, and tenants' display names, which grant nothing, so " +
        "a PostgreSQL adapter reached from its root other than those two " +
        "stores and what opening a pool reaches would be a second store of " +
        "who holds what. Reachability rather than an import, because the " +
        "shape that breaks it is a shared composition helper that opens a " +
        "pool and composes some other store beside it.",
      severity: "error",
      from: { path: "^src/roots/accessPlane[.]ts$" },
      to: {
        reachable: true,
        path: "^src/adapters/postgres/",
        pathNot:
          "^src/adapters/postgres/((inviteLinks|tenantNames|pool|schema)[.]ts$|schema/)",
      },
    },
    {
      name: "agreement-plane-reaches-only-its-agreement-store",
      comment:
        "The agreement plane is the record of who agreed to which policies, " +
        "and its role can append to that record and read nothing else. A " +
        "PostgreSQL adapter reached from its root other than its own store " +
        "and what opening a pool reaches would compose a statement its role " +
        "is refused, and an authority's or a forge's adapter would give the " +
        "process reach the deployment admits it nowhere near. Reachability " +
        "rather than an import, because the shape that breaks it is a " +
        "shared composition helper that opens a pool and composes some " +
        "other store beside it.",
      severity: "error",
      from: { path: "^src/roots/agreementPlane[.]ts$" },
      to: {
        reachable: true,
        path: "^src/adapters/(postgres|keto|spicedb|forge)/",
        pathNot:
          "^src/adapters/postgres/((policyAgreements|pool|schema)[.]ts$|schema/)",
      },
    },
    {
      name: "only-the-access-plane-reaches-the-directory",
      comment:
        "The directory's admin API has no authentication: whatever reaches " +
        "it may create an account anybody could then sign in to. So reach " +
        "is the whole control, and of every root only the access plane's, " +
        "which asks the authority whether the caller may grant every role " +
        "an invitation names before it asks the directory anything, may " +
        "reach that adapter. Reachability rather " +
        "than an import, because the shape that breaks it is a shared " +
        "composition helper that names the directory for several roots.",
      severity: "error",
      from: { path: "^src/roots/", pathNot: "^src/roots/accessPlane[.]ts$" },
      to: { reachable: true, path: "^src/adapters/kratos/" },
    },
    {
      name: "tool-server-reaches-no-database",
      comment:
        "The tool server is a client of the API: every tool it serves is the " +
        "API's to answer under the caller's own bearer, and it is the one " +
        "process a remote client on the internet reaches with no project " +
        "named. A PostgreSQL adapter or driver reached from its root would " +
        "be a second way to the data that skips the API's access checks. " +
        "Reachability rather than an import, because the shape that breaks " +
        "it is a shared composition helper that opens a pool.",
      severity: "error",
      from: { path: "^src/roots/toolServer[.]ts$" },
      to: {
        reachable: true,
        path: "^src/adapters/postgres/|node_modules/pg/",
      },
    },
    {
      name: "only-the-tool-server-reaches-the-core",
      comment:
        "The core serves the tools under whatever bearer it is handed and " +
        "binds them to no project, so a process composing it is a tool " +
        "server, and the tool server is the one root whose bearer is " +
        "verified for that resource. Reachability rather than an import, " +
        "because the shape that breaks it is a shared composition helper " +
        "that builds the tools for several roots.",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/roots/toolServer[.]ts$" },
      to: { reachable: true, path: "node_modules/@chuggy/worker-core/" },
    },
    {
      name: "only-the-spicedb-adapter-imports-its-client",
      comment:
        "src/adapters/spicedb/ is the one module that names @authzed, so " +
        "what this tree asks SpiceDB has one encoding and the vendor's types " +
        "stop at the adapter. The suites may name it too, since they test " +
        "the server it speaks to. Stated as an import rather than as " +
        "reachability, as chuggy-ui-conversation-owns-assistant-ui is: a " +
        "root composes the adapter and so reaches the client through it, " +
        "which a reachable rule would refuse.",
      severity: "error",
      from: { pathNot: "^(src/adapters/spicedb|test)/" },
      to: { path: "node_modules/@authzed/" },
    },
    {
      name: "nothing-imports-a-process-root",
      comment:
        "src/roots/ holds the graph's executable roots: they may import " +
        "everything and nothing may import them, because a root something depends on is a " +
        "module, and the layers below could then reach an adapter through " +
        "it. src/compose.ts is shared wiring rather than a root: separately " +
        "operated processes select from it without duplicating composition. " +
        "A plain import rule is complete here where the two above are " +
        "not — every path into a module ends at some module importing it " +
        "directly, and `from` is unrestricted.",
      severity: "error",
      from: { pathNot: "^src/roots/" },
      to: { path: "^src/roots/" },
    },
    {
      name: "no-source-reaches-a-suite",
      comment:
        "The suites mirror src/ and are downstream of every part of it. They " +
        "are not colocated, which is the more common idiom, because a " +
        "*.test.ts carve-out inside domain-is-pure's glob is the escape hatch " +
        "that makes a graph rule stop meaning anything: a suite may " +
        "legitimately read a file, and a pattern that admits one exception " +
        "admits the helper a decider imports. Refutation trigger: if " +
        "navigating between a module and its suite becomes the friction, " +
        "colocate and pay for the narrow exclusion instead.",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^test/" },
    },
    {
      name: "console-reaches-no-source",
      comment:
        "A console is served to a browser, so a module it reaches is a module " +
        "the browser must fetch, and nothing this tree holds outside ui/ is " +
        "something a browser can be served: src/ would mean shipping " +
        "TypeScript no browser parses, and test/ or model/ would mean " +
        "shipping what is not the product at all. A package is the one thing " +
        "outside ui/ this rule leaves to the console, because a console " +
        "bundles what it reaches and ships the bundle. Node's " +
        "own modules are not packages: they resolve to a bare specifier, so " +
        "this rule refuses them to every console. ui/chuggy-ui/terminal/ is " +
        "a directory under ui/ that Node runs and no browser is " +
        "served, so it is not judged here: " +
        "chuggy-ui-terminal-reaches-a-closed-roster names what it may " +
        "reach. ui/chuggy-ui/tools/ is the other, the console's own tooling " +
        "run by its gates, which nothing served reaches because " +
        "chuggy-ui-is-what-a-browser-fetches holds app/ to itself. Each " +
        "exemption is the directory's own and nobody else's, " +
        "because this rule starts from each module in turn, so a browser " +
        "module or a suite that reaches a builtin THROUGH terminal/ is " +
        "still a finding. A package is recognised by " +
        "the node_modules directory holding it and not by where that " +
        "directory is, because the resolver reports the install it actually " +
        "found — hoisted, linked, or beside the module. Stated as " +
        "reachability and " +
        "as one rule over the whole directory, because the shape that breaks " +
        "it is a shared helper somebody adds between a console and the server " +
        "to stop writing a constant twice — which is what src/contract/, the " +
        "one exemption above, already is.",
      severity: "error",
      from: { path: "^ui/", pathNot: "^ui/chuggy-ui/(terminal|tools)/" },
      to: {
        reachable: true,
        path: "^(?!ui/)",
        pathNot: "node_modules/|^src/contract/",
      },
    },
    {
      name: "chuggy-ui-terminal-reaches-a-closed-roster",
      comment:
        "ui/chuggy-ui/terminal/ is the setup program's entry and the " +
        "adapters it runs on under Node: the files, the listener, the " +
        "processes and the network of the machine a person runs it on. It " +
        "is bundled into one file that person's Node runs with nothing " +
        "installed beside it, so what it reaches is what that file carries " +
        "and what that Node must already have. That is a closed list: its " +
        "own files, the decision layer it is an adapter for, the public " +
        "contract and the parser the contract is written in, which are " +
        "what the decision layer itself reaches, the copy catalog and the " +
        "Fluent runtime that formats it, which is what turns the decision " +
        "layer's descriptors into the words it prints, and the modules of " +
        "Node's named here. A builtin is named by the bare specifier the resolver " +
        "reports for it, the `node:` prefix dropped and a subpath kept, and " +
        "the roster is anchored at both ends so `fs` does not admit " +
        "`fs/promises`. One is added with the adapter that needs it. The " +
        "browser's own layer is outside the list, which is what keeps a " +
        "program run in a terminal from carrying a renderer, and nothing " +
        "under app/ reaches back, which " +
        "chuggy-ui-is-what-a-browser-fetches already holds. Reachability, " +
        "because the shape that breaks it is a helper between an adapter " +
        "and a module nobody meant the program to ship.",
      severity: "error",
      from: { path: "^ui/chuggy-ui/terminal/" },
      to: {
        reachable: true,
        path: "^(?!ui/chuggy-ui/(terminal|app/core|app/copy)/)",
        pathNot:
          "^src/contract/|node_modules/zod/|node_modules/@fluent/bundle/|" +
          "^(child_process|fs|http|os|path|timers/promises)$",
      },
    },
    {
      name: "no-console-sees-another",
      comment:
        "Each directory under ui/ is a whole console: its own document root, " +
        "its own configuration, its own image. Two that need each other are " +
        "either one console or a shared module, and a shared module under " +
        "ui/ is the client dependency console-reaches-no-source refuses on " +
        "the server side and would have no reason to permit here — what a " +
        "browser fetches for one console would be decided by the other's " +
        "needs. So a constant two consoles both need is written twice, and " +
        "test/ui/ holds the copies equal, which is the arrangement already " +
        "in force between the console and the server. Capture group and " +
        "segment anchor for the same reasons no-adapter-sees-another states " +
        "them: the interesting violation is a reachable helper rather than " +
        "one console importing another by name, and an unanchored name " +
        "excuses every sibling it is a prefix of.",
      severity: "error",
      from: { path: "^ui/([^/]+)" },
      to: {
        reachable: true,
        path: "^ui/",
        pathNot: "^ui/$1(/|$)",
      },
    },
    {
      name: "chuggy-ui-is-what-a-browser-fetches",
      comment:
        "ui/chuggy-ui/app/ is the console's whole served graph: its entry " +
        "document names one module in it, the bundler follows what that " +
        "reaches, and every file it reaches is shipped. So the directory is " +
        "the boundary, and the rule the commit landing this console owes is " +
        "this one — what the browser is handed reaches its own files, the " +
        "public contract and a package, and nothing else here. The contract " +
        "and the packages are console-reaches-no-source's exemptions and are " +
        "not restated; what this adds is the rest of the console's OWN " +
        "directory, because a build has a second kind of file in it — the " +
        "build's configuration, which imports the bundler and reads a " +
        "filesystem. Nothing stops a shared constant being lifted into one " +
        "of those and imported from a component, and the result is a bundle " +
        "carrying a build tool. Reachability, because that lift arrives as a " +
        "helper belonging to neither half.",
      severity: "error",
      from: { path: "^ui/chuggy-ui/app/" },
      to: { reachable: true, path: "^ui/chuggy-ui/(?!app/)" },
    },
    {
      name: "chuggy-ui-decisions-render-nothing",
      comment:
        "ui/chuggy-ui/app/core/ is that console's decision layer and " +
        "ui/chuggy-ui/app/browser/ is what performs its effects and draws " +
        "them. A console layered some other way is not bound by a rule " +
        "about a layering it does not have, and states its own with the " +
        "commit that lands it. The core reaches its own files, the " +
        "public contract, the parser the contract is written in, and the " +
        "query cache's own renderer-free core, whose types are what tag a " +
        "query key with the data under it — a closed list, so React, the " +
        "router, the cache's React bindings and the platform's own globals " +
        "are all outside it. What it buys is that the " +
        "client, the parsers, the authorization flow, the stream and the " +
        "cache decisions are all reachable from a suite with no renderer: a " +
        "decision that reached a component would need one mounted to be " +
        "tested, and a suite that mounts a tree to check a bound is a suite " +
        "nobody adds a case to. Reachability, because the shape that breaks " +
        "it is a hook somebody adds between the two. Written over every " +
        "console at once with a $1 backreference it would say the same " +
        "thing and fire on nothing: dependency-cruiser substitutes a " +
        "capture group into `to.pathNot`, and into `to.path` on a plain " +
        "dependency rule, but not into `to.path` on a `reachable` one, " +
        "where it matches nothing and the rule passes everything. " +
        "check-boundaries.test.sh carries the case that would go quiet.",
      severity: "error",
      from: { path: "^ui/chuggy-ui/app/core/" },
      to: {
        reachable: true,
        path: "^(?!ui/chuggy-ui/app/core/)",
        pathNot:
          "^src/contract/|node_modules/zod/|node_modules/@tanstack/query-core/",
      },
    },
    {
      name: "chuggy-ui-copy-reaches-only-decisions",
      comment:
        "ui/chuggy-ui/app/copy/ is the console's copy catalog and what " +
        "formats a descriptor from it, for the browser's layer and for the " +
        "terminal program alike: it reaches its own files, the decision " +
        "layer whose descriptor types it formats, and a package, and no " +
        "module of browser/ or terminal/. What it buys is that the program " +
        "run in a terminal can print through it without carrying a " +
        "renderer, and a primitive can draw through it without reaching an " +
        "effect. Reachability, because the shape that breaks it is a " +
        "helper the catalog grows to read where the page is.",
      severity: "error",
      from: { path: "^ui/chuggy-ui/app/copy/" },
      to: {
        reachable: true,
        path: "^ui/chuggy-ui/(?!app/(copy|core)/)",
      },
    },
    {
      name: "chuggy-ui-primitives-reach-no-effect",
      comment:
        "ui/chuggy-ui/app/browser/ui/ draws values and performs nothing: it " +
        "reaches its own files, the decision layer, the contract and a package, " +
        "and no other module of browser/ — not the query client, the stream, the " +
        "router adapters or the ports. What it buys is that every primitive " +
        "mounts in a suite with render() and no provider, so a state a page can " +
        "draw is asserted without a scripted API. Reachability, because the " +
        "shape that breaks it is a hook a primitive grows to read a clock.",
      severity: "error",
      from: { path: "^ui/chuggy-ui/app/browser/ui/" },
      to: {
        reachable: true,
        path: "^ui/chuggy-ui/app/browser/(?!ui/)",
      },
    },
    {
      name: "chuggy-ui-conversation-owns-assistant-ui",
      comment:
        "ui/chuggy-ui/app/browser/conversation/ is the only module that " +
        "names @assistant-ui, so the console holds one account of what a " +
        "conversation is: the thread page, the run's transcript and the " +
        "lead's dispatches draw the same component rather than three " +
        "readings of the same records, and replacing the vendor — or " +
        "meeting a breaking version of it — is one directory's work. " +
        "Stated as an import rather than as reachability, which is the " +
        "exception in this file and is the point of the rule: every page " +
        "that draws a conversation MOUNTS this directory and so reaches the " +
        "package through it, and a reachable rule would refuse the adoption " +
        "this exists to protect. Nothing is given up by it, because the " +
        "shape reachability catches elsewhere — a relay between a page and " +
        "the package — is itself a module naming @assistant-ui, and is " +
        "either in this directory or is what this refuses.",
      severity: "error",
      from: {
        path: "^ui/chuggy-ui/app/",
        pathNot: "^ui/chuggy-ui/app/browser/conversation/",
      },
      to: { path: "node_modules/@assistant-ui/" },
    },
    {
      name: "chuggy-ui-conversation-reaches-only-primitives",
      comment:
        "ui/chuggy-ui/app/browser/conversation/ draws what it is handed: it " +
        "reaches its own files, the decision layer, the primitives under " +
        "browser/ui/, the contract and a package, and no other module of " +
        "browser/ — not the query client, the router adapters, the stream " +
        "or the ports. What it buys is that the surface every screen shares " +
        "mounts in a suite with render() and no provider, so what a " +
        "conversation draws is asserted without a scripted API; a surface " +
        "that read for itself would also be a second place the pages' own " +
        "reads are decided, and the two would answer differently on the " +
        "day one of them was changed. Reachability, because the shape that " +
        "breaks it is a hook this directory grows to fetch one more turn.",
      severity: "error",
      from: { path: "^ui/chuggy-ui/app/browser/conversation/" },
      to: {
        reachable: true,
        path: "^ui/chuggy-ui/app/browser/(?!ui/|conversation/)",
      },
    },
    {
      name: "source-names-the-contract-by-path",
      comment:
        "The package name is the pod's. The server's and the console's " +
        "images install their packages before src/contract/ is copied in, so " +
        "whether the workspace link exists there is the installer's " +
        "business; the relative path is the file both builds copy.",
      severity: "error",
      from: { path: "^(src|ui)/" },
      to: {
        path: "^src/contract/",
        dependencyTypes: ["aliased-workspace"],
      },
    },
    {
      name: "no-circular-dependency",
      comment: "A cycle makes the layer a module belongs to unanswerable.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-orphan-module",
      comment:
        "A module nothing reaches is either dead or a boundary nobody crossed; " +
        "either way it is not what the tree claims to hold. The composition " +
        "process root needs no carve-out here and has none: an orphan is a module with " +
        "no dependents AND no dependencies, and a root that composes anything " +
        "has dependencies. A root that stopped having them would be composing " +
        "nothing, which is what this rule should say about it.",
      severity: "error",
      from: { orphan: true, pathNot: "\\.d\\.ts$" },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // A console's build output is not this tree's source: it is generated,
    // it is not in git, and a bundle is one module reaching everything by
    // construction. Every other gate is scoped by `git ls-files`; this one
    // walks directories, so the one kind of directory that is output rather
    // than input is named here.
    exclude: { path: "^ui/[^/]+/dist/" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".js"],
    },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};
