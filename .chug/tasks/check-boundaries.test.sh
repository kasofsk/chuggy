#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-boundaries.sh"
ROOT="$(cd "$HERE/../.." && pwd)"
trap 'rm -rf "$WORK"' EXIT

R="$WORK/repo"

run_in() {
	OUT="$WORK/.out"
	set +e
	(cd "$1" && "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

fixture() {
	rm -rf "$R"
	mkdir -p "$R/src/domain" "$R/test"
	cp "$ROOT/tsconfig.json" "$R/tsconfig.json"
	cp "$ROOT/.dependency-cruiser.cjs" "$R/.dependency-cruiser.cjs"
	printf '%s\n' '{ "name": "fixture", "private": true, "type": "module" }' > "$R/package.json"
	ln -s "$ROOT/node_modules" "$R/node_modules"
	git -C "$R" init -q -b main
	git -C "$R" config user.email t@example.com
	git -C "$R" config user.name t
}

seal() {
	git -C "$R" add -A
	run_in "$R"
}

run_in "$WORK"
check "outside a git checkout exits 2, not 0" 2 "$RC" "not a git checkout"

fixture
rm "$R/.dependency-cruiser.cjs"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
seal
check "no config exits 2, not 0" 2 "$RC" "there are no rules to apply"

fixture
seal
check "an empty src exits 2, not 0" 2 "$RC" "the graph would be empty"

fixture
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
seal
check "a clean graph passes" 0 "$RC" "graph clean"
check "the clean line counts the modules cruised" 0 "$RC" "across 2 module(s)"

fixture
printf '%s\n' 'import { join } from "node:path"' 'export const x = join("a", "b")' > "$R/src/domain/a.ts"
seal
check "the domain may not import a platform module" 1 "$RC" "domain-is-pure:"

fixture
mkdir -p "$R/src/domain/util"
printf '%s\n' 'import { join } from "node:path"' 'export const paths = (a: string) => join(a, "b")' > "$R/src/domain/util/paths.ts"
printf '%s\n' 'import { paths } from "./util/paths.ts"' 'export const decide = () => paths("x")' > "$R/src/domain/a.ts"
seal
check "the domain may not REACH a platform module transitively" 1 "$RC" "domain-is-pure:"

fixture
mkdir -p "$R/src/interpreter"
printf '%s\n' 'export const port = 1' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../interpreter/port.ts"' 'export const x = port' > "$R/src/domain/a.ts"
seal
check "the domain may not reach outward" 1 "$RC" "domain-is-pure:"

fixture
mkdir -p "$R/src/contract" "$R/src/interpreter"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { z } from "zod"' 'export const wire = z.literal(1)' > "$R/src/contract/wire.ts"
printf '%s\n' 'import { wire } from "../contract/wire.ts"' 'export const port = wire' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../src/interpreter/port.ts"' 'import { x } from "../src/domain/a.ts"' 'export const z = port ? x : x' > "$R/test/a.test.ts"
seal
check "the contract may import its parser and be imported" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/src/contract"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { join } from "node:path"' 'export const wire = join("a", "b")' > "$R/src/contract/wire.ts"
printf '%s\n' 'import { wire } from "../src/contract/wire.ts"' 'import { x } from "../src/domain/a.ts"' 'export const y = wire + String(x)' > "$R/test/a.test.ts"
seal
check "the contract may not import a platform module" 1 "$RC" "contract-reaches-only-zod:"

fixture
mkdir -p "$R/src/contract" "$R/src/interpreter" "$R/src/shared"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const port = 1' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../interpreter/port.ts"' 'export const relay = port' > "$R/src/shared/relay.ts"
printf '%s\n' 'import { relay } from "../shared/relay.ts"' 'export const wire = relay' > "$R/src/contract/wire.ts"
printf '%s\n' 'import { wire } from "../src/contract/wire.ts"' 'import { x } from "../src/domain/a.ts"' 'export const y = wire + x' > "$R/test/a.test.ts"
seal
check "a relay out of the contract is caught like any other module" 1 "$RC" "contract-reaches-only-zod:"

fixture
mkdir -p "$R/src/actor"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../domain/a.ts"' 'export const y = x' > "$R/src/actor/b.ts"
printf '%s\n' 'import { y } from "../src/actor/b.ts"' 'export const z = y' > "$R/test/a.test.ts"
seal
check "the actor importing the domain is clean" 0 "$RC" "graph clean"
check "the clean actor graph counts every module cruised" 0 "$RC" "across 3 module(s)"

fixture
mkdir -p "$R/src/actor"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../domain/a.ts"' 'import { join } from "node:path"' 'export const y = join("a", String(x))' > "$R/src/actor/b.ts"
printf '%s\n' 'import { y } from "../src/actor/b.ts"' 'export const z = y' > "$R/test/a.test.ts"
seal
check "the actor may not import a platform module" 1 "$RC" "actor-sees-domain-only:"

fixture
mkdir -p "$R/src/actor"
printf '%s\n' 'import { join } from "node:path"' 'export const x = join("a", "b")' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../domain/a.ts"' 'export const y = x' > "$R/src/actor/b.ts"
printf '%s\n' 'import { y } from "../src/actor/b.ts"' 'export const z = y' > "$R/test/a.test.ts"
seal
check "the actor may not REACH a platform module transitively" 1 "$RC" "actor-sees-domain-only:"

fixture
printf '%s\n' 'export const helper = 1' > "$R/test/helper.ts"
printf '%s\n' 'import { helper } from "../../test/helper.ts"' 'export const x = helper' > "$R/src/domain/a.ts"
seal
check "a source reaching a suite is a finding" 1 "$RC" "domain-is-pure:"

fixture
mkdir -p "$R/src/actor" "$R/src/interpreter" "$R/src/adapters"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../domain/a.ts"' 'export const decided = x' > "$R/src/actor/b.ts"
printf '%s\n' 'import { decided } from "../actor/b.ts"' 'export const port = decided' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../interpreter/port.ts"' 'export const stub = port' > "$R/src/adapters/stub.ts"
printf '%s\n' 'import { stub } from "./adapters/stub.ts"' 'export const wired = stub' > "$R/src/compose.ts"
printf '%s\n' 'import { stub } from "../src/adapters/stub.ts"' 'export const z = stub' > "$R/test/a.test.ts"
seal
check "the layers below the composition root import inward and stay clean" 0 "$RC" "graph clean"
check "the composition root is cruised, not absent" 0 "$RC" "across 6 module(s)"

fixture
mkdir -p "$R/src/interpreter" "$R/src/adapters"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const stub = 1' > "$R/src/adapters/stub.ts"
printf '%s\n' 'import { stub } from "../adapters/stub.ts"' 'export const port = stub' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../src/interpreter/port.ts"' 'import { x } from "../src/domain/a.ts"' 'export const z = port + x' > "$R/test/a.test.ts"
seal
check "the interpreter may not import an adapter" 1 "$RC" "interpreter-constructs-no-adapter:"

fixture
mkdir -p "$R/src/interpreter" "$R/src/adapters" "$R/src/shared"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const stub = 1' > "$R/src/adapters/stub.ts"
printf '%s\n' 'import { stub } from "../adapters/stub.ts"' 'export const relay = stub' > "$R/src/shared/relay.ts"
printf '%s\n' 'import { relay } from "../shared/relay.ts"' 'export const port = relay' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../src/interpreter/port.ts"' 'import { x } from "../src/domain/a.ts"' 'export const z = port + x' > "$R/test/a.test.ts"
seal
check "the interpreter may not REACH an adapter through a relay" 1 "$RC" "interpreter-constructs-no-adapter:"

fixture
mkdir -p "$R/src/adapters"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const two = 2' > "$R/src/adapters/two.ts"
printf '%s\n' 'import { two } from "./two.ts"' 'export const one = two' > "$R/src/adapters/one.ts"
printf '%s\n' 'import { one } from "../src/adapters/one.ts"' 'import { x } from "../src/domain/a.ts"' 'export const z = one + x' > "$R/test/a.test.ts"
seal
check "one adapter may not import another" 1 "$RC" "no-adapter-sees-another:"

fixture
mkdir -p "$R/src/adapters" "$R/src/shared"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const two = 2' > "$R/src/adapters/two.ts"
printf '%s\n' 'import { two } from "../adapters/two.ts"' 'export const relay = two' > "$R/src/shared/relay.ts"
printf '%s\n' 'import { relay } from "../shared/relay.ts"' 'export const one = relay' > "$R/src/adapters/one.ts"
printf '%s\n' 'import { one } from "../src/adapters/one.ts"' 'import { x } from "../src/domain/a.ts"' 'export const z = one + x' > "$R/test/a.test.ts"
seal
check "one adapter may not REACH another through a shared helper" 1 "$RC" "no-adapter-sees-another:"

fixture
mkdir -p "$R/src/adapters/one"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const rows = 2' > "$R/src/adapters/one/rows.ts"
printf '%s\n' 'import { rows } from "./rows.ts"' 'export const store = rows' > "$R/src/adapters/one/store.ts"
printf '%s\n' 'import { store } from "../src/adapters/one/store.ts"' 'import { x } from "../src/domain/a.ts"' 'export const z = store + x' > "$R/test/a.test.ts"
seal
check "the modules of one adapter directory are one adapter" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/src/adapters/one"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const legacy = 2' > "$R/src/adapters/oneLegacy.ts"
printf '%s\n' 'import { legacy } from "../oneLegacy.ts"' 'export const store = legacy' > "$R/src/adapters/one/store.ts"
printf '%s\n' 'import { store } from "../src/adapters/one/store.ts"' 'import { x } from "../src/domain/a.ts"' 'export const z = store + x' > "$R/test/a.test.ts"
seal
check "an adapter directory may not import the adapter its name prefixes" 1 "$RC" "no-adapter-sees-another:"

fixture
mkdir -p "$R/src/roots"
printf '%s\n' 'export const wired = 1' > "$R/src/roots/service.ts"
printf '%s\n' 'import { wired } from "../src/roots/service.ts"' 'export const z = wired' > "$R/test/a.test.ts"
seal
check "importing a process root is a finding" 1 "$RC" "nothing-imports-a-process-root:"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/hydra" "$R/src/adapters/postgres"
printf '%s\n' 'export const clients = 1' > "$R/src/adapters/hydra/clients.ts"
printf '%s\n' 'export const registry = 1' > "$R/src/adapters/postgres/registry.ts"
printf '%s\n' 'import { registry } from "../adapters/postgres/registry.ts"' 'export const plane = registry' > "$R/src/roots/poolPlane.ts"
printf '%s\n' 'import { clients } from "../adapters/hydra/clients.ts"' 'export const registered = clients' > "$R/src/roots/nativeHttp.ts"
seal
check "the plane's root may reach a registry, and the API's root the issuer" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/hydra"
printf '%s\n' 'export const clients = 1' > "$R/src/adapters/hydra/clients.ts"
printf '%s\n' 'import { clients } from "../adapters/hydra/clients.ts"' 'export const plane = clients' > "$R/src/roots/poolPlane.ts"
seal
check "the plane's root may not import the issuer's admin adapter" 1 "$RC" "pool-plane-mints-no-credential:"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/hydra"
printf '%s\n' 'export const clients = 1' > "$R/src/adapters/hydra/clients.ts"
printf '%s\n' 'import { clients } from "./adapters/hydra/clients.ts"' 'export const wired = clients' > "$R/src/compose.ts"
printf '%s\n' 'import { wired } from "../compose.ts"' 'export const plane = wired' > "$R/src/roots/poolPlane.ts"
seal
check "the plane's root may not REACH the issuer's admin adapter through a composition helper" 1 "$RC" "pool-plane-mints-no-credential:"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/spicedb" "$R/src/adapters/postgres/schema"
printf '%s\n' 'export const tuples = 1' > "$R/src/adapters/spicedb/tuples.ts"
printf '%s\n' 'export const role = 1' > "$R/src/adapters/postgres/schema/shared.ts"
printf '%s\n' 'import { role } from "./schema/shared.ts"' 'export const schema = role' > "$R/src/adapters/postgres/schema.ts"
printf '%s\n' 'import { schema } from "./schema.ts"' 'export const pool = schema' > "$R/src/adapters/postgres/pool.ts"
printf '%s\n' 'import { pool } from "./pool.ts"' 'export const links = pool' > "$R/src/adapters/postgres/inviteLinks.ts"
printf '%s\n' 'import { pool } from "./pool.ts"' 'export const names = pool' > "$R/src/adapters/postgres/tenantNames.ts"
printf '%s\n' 'export const registry = 1' > "$R/src/adapters/postgres/registry.ts"
printf '%s\n' 'import { tuples } from "../adapters/spicedb/tuples.ts"' 'import { links } from "../adapters/postgres/inviteLinks.ts"' 'import { names } from "../adapters/postgres/tenantNames.ts"' 'import { pool } from "../adapters/postgres/pool.ts"' 'import { role } from "../adapters/postgres/schema/shared.ts"' 'export const plane = tuples + links + names + pool + role' > "$R/src/roots/accessPlane.ts"
printf '%s\n' 'import { registry } from "../adapters/postgres/registry.ts"' 'export const plane = registry' > "$R/src/roots/poolPlane.ts"
seal
check "the access plane's root may reach the authority, its link and name stores and a pool, and another root a database" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/postgres"
printf '%s\n' 'export const registry = 1' > "$R/src/adapters/postgres/registry.ts"
printf '%s\n' 'import { registry } from "../adapters/postgres/registry.ts"' 'export const plane = registry' > "$R/src/roots/accessPlane.ts"
seal
check "the access plane's root may not import a database adapter but its link and name stores" 1 "$RC" "access-plane-reaches-only-its-link-and-name-stores:"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/postgres"
printf '%s\n' 'export const registry = 1' > "$R/src/adapters/postgres/registry.ts"
printf '%s\n' 'import { registry } from "./adapters/postgres/registry.ts"' 'export const wired = registry' > "$R/src/compose.ts"
printf '%s\n' 'import { wired } from "../compose.ts"' 'export const plane = wired' > "$R/src/roots/accessPlane.ts"
seal
check "the access plane's root may not REACH a database adapter but its link and name stores through a composition helper" 1 "$RC" "access-plane-reaches-only-its-link-and-name-stores:"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/http" "$R/src/adapters/spicedb" "$R/src/adapters/postgres/schema"
printf '%s\n' 'export const oidc = 1' > "$R/src/adapters/http/oidc.ts"
printf '%s\n' 'export const tuples = 1' > "$R/src/adapters/spicedb/tuples.ts"
printf '%s\n' 'export const role = 1' > "$R/src/adapters/postgres/schema/shared.ts"
printf '%s\n' 'import { role } from "./schema/shared.ts"' 'export const schema = role' > "$R/src/adapters/postgres/schema.ts"
printf '%s\n' 'import { schema } from "./schema.ts"' 'export const pool = schema' > "$R/src/adapters/postgres/pool.ts"
printf '%s\n' 'import { pool } from "./pool.ts"' 'export const agreements = pool' > "$R/src/adapters/postgres/policyAgreements.ts"
printf '%s\n' 'export const registry = 1' > "$R/src/adapters/postgres/registry.ts"
printf '%s\n' 'import { oidc } from "../adapters/http/oidc.ts"' 'import { agreements } from "../adapters/postgres/policyAgreements.ts"' 'import { pool } from "../adapters/postgres/pool.ts"' 'import { role } from "../adapters/postgres/schema/shared.ts"' 'export const plane = oidc + agreements + pool + role' > "$R/src/roots/agreementPlane.ts"
printf '%s\n' 'import { registry } from "../adapters/postgres/registry.ts"' 'import { tuples } from "../adapters/spicedb/tuples.ts"' 'export const plane = registry + tuples' > "$R/src/roots/poolPlane.ts"
seal
check "the agreement plane's root may reach its store, a pool and the issuer, and another root a database and the authority" 0 "$RC" "graph clean"

for refused in postgres/registry spicedb/access forge/forge; do
	fixture
	mkdir -p "$R/src/roots" "$R/src/adapters/${refused%/*}"
	printf '%s\n' 'export const refused = 1' > "$R/src/adapters/$refused.ts"
	printf '%s\n' "import { refused } from \"../adapters/$refused.ts\"" 'export const plane = refused' > "$R/src/roots/agreementPlane.ts"
	seal
	check "the agreement plane's root may not import $refused" 1 "$RC" "agreement-plane-reaches-only-its-agreement-store:"

	fixture
	mkdir -p "$R/src/roots" "$R/src/adapters/${refused%/*}"
	printf '%s\n' 'export const refused = 1' > "$R/src/adapters/$refused.ts"
	printf '%s\n' "import { refused } from \"./adapters/$refused.ts\"" 'export const wired = refused' > "$R/src/compose.ts"
	printf '%s\n' 'import { wired } from "../compose.ts"' 'export const plane = wired' > "$R/src/roots/agreementPlane.ts"
	seal
	check "the agreement plane's root may not REACH $refused through a composition helper" 1 "$RC" "agreement-plane-reaches-only-its-agreement-store:"
done

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/kratos"
printf '%s\n' 'export const identities = 1' > "$R/src/adapters/kratos/identities.ts"
printf '%s\n' 'import { identities } from "./adapters/kratos/identities.ts"' 'export const wired = identities' > "$R/src/compose.ts"
printf '%s\n' 'import { identities } from "../adapters/kratos/identities.ts"' 'import { wired } from "../compose.ts"' 'export const plane = identities + wired' > "$R/src/roots/accessPlane.ts"
seal
check "the access plane's root may reach the directory, directly and through a composition helper" 0 "$RC" "graph clean"

for directory_root in nativeHttp poolPlane; do
	fixture
	mkdir -p "$R/src/roots" "$R/src/adapters/kratos"
	printf '%s\n' 'export const identities = 1' > "$R/src/adapters/kratos/identities.ts"
	printf '%s\n' 'import { identities } from "../adapters/kratos/identities.ts"' 'export const root = identities' > "$R/src/roots/$directory_root.ts"
	seal
	check "the $directory_root root may not import the directory's adapter" 1 "$RC" "only-the-access-plane-reaches-the-directory:"

	fixture
	mkdir -p "$R/src/roots" "$R/src/adapters/kratos"
	printf '%s\n' 'export const identities = 1' > "$R/src/adapters/kratos/identities.ts"
	printf '%s\n' 'import { identities } from "./adapters/kratos/identities.ts"' 'export const wired = identities' > "$R/src/compose.ts"
	printf '%s\n' 'import { wired } from "../compose.ts"' 'export const root = wired' > "$R/src/roots/$directory_root.ts"
	seal
	check "the $directory_root root may not REACH the directory's adapter through a composition helper" 1 "$RC" "only-the-access-plane-reaches-the-directory:"
done

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/http" "$R/src/adapters/postgres"
printf '%s\n' 'export const oidc = 1' > "$R/src/adapters/http/oidc.ts"
printf '%s\n' 'export const pool = 1' > "$R/src/adapters/postgres/pool.ts"
printf '%s\n' 'import { oidc } from "../adapters/http/oidc.ts"' 'import { hostedToolServer } from "@chuggy/worker-core/hostedTools.mjs"' 'export const root = [oidc, hostedToolServer]' > "$R/src/roots/toolServer.ts"
printf '%s\n' 'import pg from "pg"' 'import { pool } from "../adapters/postgres/pool.ts"' 'export const root = [pg, pool]' > "$R/src/roots/nativeHttp.ts"
seal
check "the tool server's root may reach the issuer and the core, and another root a database" 0 "$RC" "graph clean"

for database in pg adapters/postgres/pool.ts; do
	case "$database" in
	pg) from_root=pg from_compose=pg ;;
	*) from_root="../$database" from_compose="./$database" ;;
	esac
	fixture
	mkdir -p "$R/src/roots" "$R/src/adapters/postgres"
	printf '%s\n' 'export const pool = 1' > "$R/src/adapters/postgres/pool.ts"
	printf '%s\n' "import * as database from \"$from_root\"" 'export const root = database' > "$R/src/roots/toolServer.ts"
	seal
	check "the tool server's root may not import $database" 1 "$RC" "tool-server-reaches-no-database:"

	fixture
	mkdir -p "$R/src/roots" "$R/src/adapters/postgres"
	printf '%s\n' 'export const pool = 1' > "$R/src/adapters/postgres/pool.ts"
	printf '%s\n' "import * as database from \"$from_compose\"" 'export const wired = database' > "$R/src/compose.ts"
	printf '%s\n' 'import { wired } from "../compose.ts"' 'export const root = wired' > "$R/src/roots/toolServer.ts"
	seal
	check "the tool server's root may not REACH $database through a composition helper" 1 "$RC" "tool-server-reaches-no-database:"
done

fixture
mkdir -p "$R/src/roots"
printf '%s\n' 'import { hostedToolServer } from "@chuggy/worker-core/hostedTools.mjs"' 'export const root = hostedToolServer' > "$R/src/roots/nativeHttp.ts"
seal
check "another root may not import the core" 1 "$RC" "only-the-tool-server-reaches-the-core:"

fixture
mkdir -p "$R/src/roots"
printf '%s\n' 'import { hostedToolServer } from "@chuggy/worker-core/hostedTools.mjs"' 'export const wired = hostedToolServer' > "$R/src/compose.ts"
printf '%s\n' 'import { wired } from "../compose.ts"' 'export const root = wired' > "$R/src/roots/nativeHttp.ts"
seal
check "another root may not REACH the core through a composition helper" 1 "$RC" "only-the-tool-server-reaches-the-core:"

fixture
mkdir -p "$R/src/roots" "$R/src/adapters/spicedb"
printf '%s\n' 'import { v1 } from "@authzed/authzed-node"' 'export const client = v1' > "$R/src/adapters/spicedb/client.ts"
printf '%s\n' 'import { client } from "../adapters/spicedb/client.ts"' 'export const root = client' > "$R/src/roots/accessPlane.ts"
printf '%s\n' 'import { v1 } from "@authzed/authzed-node"' 'export const suite = v1' > "$R/test/serve.test.ts"
seal
check "the adapter and a suite may name the client, and a root may compose the adapter" 0 "$RC" "graph clean"

for importer in roots/accessPlane.ts interpreter/access.ts; do
	fixture
	mkdir -p "$R/src/${importer%/*}"
	printf '%s\n' 'import { v1 } from "@authzed/authzed-node"' 'export const root = v1' > "$R/src/$importer"
	seal
	check "src/$importer may not import the SpiceDB client" 1 "$RC" "only-the-spicedb-adapter-imports-its-client:"
done

fixture
mkdir -p "$R/src/interpreter"
printf '%s\n' 'export const helper = 1' > "$R/test/helper.ts"
printf '%s\n' 'import { helper } from "../../test/helper.ts"' 'export const port = helper' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../src/interpreter/port.ts"' 'export const z = port' > "$R/test/a.test.ts"
seal
check "a source reaching a suite is a finding under its own rule" 1 "$RC" "no-source-reaches-a-suite:"

fixture
printf '%s\n' 'import { b } from "./b.ts"' 'export const a = b' > "$R/src/domain/a.ts"
printf '%s\n' 'import { a } from "./a.ts"' 'export const b = a' > "$R/src/domain/b.ts"
seal
check "a cycle is a finding" 1 "$RC" "no-circular-dependency:"

fixture
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const orphaned = 1' > "$R/src/domain/orphan.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
seal
check "an orphan module is a finding" 1 "$RC" "no-orphan-module:"

fixture
mkdir -p "$R/ui/one/app" "$R/src/contract"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const wireVersion = 1' > "$R/src/contract/wire.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { wireVersion } from "../../../src/contract/wire.ts"' 'export const decide = () => wireVersion' > "$R/ui/one/app/decide.js"
seal
check "a console may reach the public contract" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/one/app" "$R/src/adapters"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'export const stub = 1' > "$R/src/adapters/stub.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { stub } from "../../../src/adapters/stub.js"' 'export const decide = () => stub' > "$R/ui/one/app/decide.js"
seal
check "a console may not reach an adapter" 1 "$RC" "console-reaches-no-source:"

fixture
mkdir -p "$R/ui/one/app"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../../../src/domain/a.ts"' 'export const shared = x' > "$R/ui/one/app/shared.js"
printf '%s\n' 'import { shared } from "./shared.js"' 'export const decide = () => shared' > "$R/ui/one/app/decide.js"
seal
check "the console may not REACH the server's source" 1 "$RC" "console-reaches-no-source:"

fixture
mkdir -p "$R/ui/one/app"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { z } from "zod"' 'export const decide = () => z' > "$R/ui/one/app/decide.js"
seal
check "a console may reach a package" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/one/app" "$R/ui/two/app"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const shared = () => 1' > "$R/ui/one/app/shared.js"
printf '%s\n' 'import { shared } from "../../one/app/shared.js"' 'export const relay = shared' > "$R/ui/two/app/relay.js"
printf '%s\n' 'import { relay } from "./relay.js"' 'export const decide = () => relay()' > "$R/ui/two/app/decide.js"
seal
check "one console may not REACH another" 1 "$RC" "no-console-sees-another:"

fixture
mkdir -p "$R/ui/one/src"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { readFileSync } from "node:fs"' 'export const read = readFileSync' > "$R/ui/one/src/decide.ts"
seal
check "a console that builds may not reach a platform module" 1 "$RC" "console-reaches-no-source:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/browser"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const built = 1' > "$R/ui/chuggy-ui/vite.config.ts"
printf '%s\n' 'import { built } from "../../vite.config.ts"' 'export const relay = built' > "$R/ui/chuggy-ui/app/browser/relay.ts"
printf '%s\n' 'import { relay } from "./relay.ts"' 'export const draw = () => relay' > "$R/ui/chuggy-ui/app/browser/draw.ts"
seal
check "the served source may not REACH the build's own configuration" 1 "$RC" "chuggy-ui-is-what-a-browser-fetches:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/core" "$R/ui/chuggy-ui/app/browser"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const draw = () => 1' > "$R/ui/chuggy-ui/app/browser/draw.ts"
printf '%s\n' 'import { draw } from "../browser/draw.ts"' 'export const relay = draw' > "$R/ui/chuggy-ui/app/core/relay.ts"
printf '%s\n' 'import { relay } from "./relay.ts"' 'export const decide = () => relay()' > "$R/ui/chuggy-ui/app/core/decide.ts"
seal
check "a decision may not REACH the layer that draws it" 1 "$RC" "chuggy-ui-decisions-render-nothing:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/core" "$R/ui/chuggy-ui/app/browser" "$R/src/contract"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { z } from "zod"' 'export const wire = z.literal(1)' > "$R/src/contract/wire.ts"
printf '%s\n' 'import { wire } from "../../../../src/contract/wire.ts"' 'export const decide = () => wire' > "$R/ui/chuggy-ui/app/core/decide.ts"
printf '%s\n' 'import { decide } from "../core/decide.ts"' 'export const draw = () => decide()' > "$R/ui/chuggy-ui/app/browser/draw.ts"
seal
check "a decision may reach the contract, and what draws may reach it" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/chuggy-ui/app/core"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import type { DataTag } from "@tanstack/query-core"' 'export type Keyed = DataTag<readonly unknown[], number>' > "$R/ui/chuggy-ui/app/core/keyed.ts"
seal
check "a decision may reach the query cache's renderer-free core" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/chuggy-ui/app/core"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import type { DataTag } from "@tanstack/react-query"' 'export type Keyed = DataTag<readonly unknown[], number>' > "$R/ui/chuggy-ui/app/core/keyed.ts"
seal
check "a decision may not reach the query cache's React bindings" 1 "$RC" "chuggy-ui-decisions-render-nothing:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal" "$R/ui/chuggy-ui/app/core"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const decide = () => 1' > "$R/ui/chuggy-ui/app/core/decide.ts"
printf '%s\n' 'import { readFileSync } from "node:fs"' 'import { decide } from "../app/core/decide.ts"' 'export const read = () => readFileSync(String(decide()))' > "$R/ui/chuggy-ui/terminal/ports.ts"
seal
check "the terminal program may reach a rostered module of Node's and the decisions" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { createConnection } from "node:net"' 'export const main = () => createConnection' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "the terminal program may not reach a module of Node's off its roster" 1 "$RC" "chuggy-ui-terminal-reaches-a-closed-roster:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal" "$R/ui/chuggy-ui/app/core"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { createConnection } from "node:net"' 'export const relay = createConnection' > "$R/ui/chuggy-ui/app/core/relay.ts"
printf '%s\n' 'import { relay } from "../app/core/relay.ts"' 'export const main = () => relay' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "the terminal program may not REACH a module of Node's off its roster through the decisions" 1 "$RC" "chuggy-ui-terminal-reaches-a-closed-roster:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { readFile } from "node:fs/promises"' 'export const main = () => readFile' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "a rostered module of Node's does not admit its subpaths" 1 "$RC" "chuggy-ui-terminal-reaches-a-closed-roster:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { parse } from "yaml"' 'export const main = () => parse' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "the terminal program may not reach a package that is not the contract's parser" 1 "$RC" "chuggy-ui-terminal-reaches-a-closed-roster:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { x } from "../../../src/domain/a.ts"' 'export const main = () => x' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "the terminal program may not reach the server's source outside the contract" 1 "$RC" "chuggy-ui-terminal-reaches-a-closed-roster:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal" "$R/ui/chuggy-ui/app/core" "$R/ui/chuggy-ui/app/browser"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const draw = () => 1' > "$R/ui/chuggy-ui/app/browser/draw.ts"
printf '%s\n' 'import { draw } from "../browser/draw.ts"' 'export const relay = draw' > "$R/ui/chuggy-ui/app/core/relay.ts"
printf '%s\n' 'import { relay } from "../app/core/relay.ts"' 'export const main = () => relay()' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "the terminal program may not REACH the browser's layer" 1 "$RC" "chuggy-ui-terminal-reaches-a-closed-roster:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal" "$R/ui/chuggy-ui/app/browser"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const nowMs = () => Date.now()' > "$R/ui/chuggy-ui/terminal/ports.ts"
printf '%s\n' 'import { nowMs } from "../../terminal/ports.ts"' 'export const relay = nowMs' > "$R/ui/chuggy-ui/app/browser/relay.ts"
printf '%s\n' 'import { relay } from "./relay.ts"' 'export const draw = () => relay()' > "$R/ui/chuggy-ui/app/browser/draw.ts"
seal
check "the served source may not REACH the terminal program" 1 "$RC" "chuggy-ui-is-what-a-browser-fetches:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal" "$R/ui/chuggy-ui/test"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { readFileSync } from "node:fs"' 'export const read = readFileSync' > "$R/ui/chuggy-ui/terminal/ports.ts"
printf '%s\n' 'import { read } from "../terminal/ports.ts"' 'export const relay = read' > "$R/ui/chuggy-ui/test/relay.ts"
printf '%s\n' 'import { relay } from "./relay.ts"' 'export const suite = () => relay' > "$R/ui/chuggy-ui/test/setup.test.ts"
seal
check "a console suite may not REACH a module of Node's through the terminal program" 1 "$RC" "console-reaches-no-source:"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal" "$R/ui/chuggy-ui/app/copy" "$R/ui/chuggy-ui/app/core"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export type Copy = { readonly id: string }' > "$R/ui/chuggy-ui/app/core/copy.ts"
printf '%s\n' 'import { FluentBundle } from "@fluent/bundle"' 'import type { Copy } from "../core/copy.ts"' 'export const text = (copy: Copy) => new FluentBundle("en").hasMessage(copy.id)' > "$R/ui/chuggy-ui/app/copy/copyBundle.ts"
printf '%s\n' 'import { text } from "../app/copy/copyBundle.ts"' 'export const main = () => text({ id: "x" })' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "the terminal program may reach the copy catalog and the Fluent runtime" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/chuggy-ui/terminal" "$R/ui/chuggy-ui/app/copy"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { useLocalization } from "@fluent/react"' 'export const relay = useLocalization' > "$R/ui/chuggy-ui/app/copy/relay.ts"
printf '%s\n' 'import { relay } from "../app/copy/relay.ts"' 'export const main = () => relay' > "$R/ui/chuggy-ui/terminal/main.ts"
seal
check "the terminal program may not REACH Fluent's React bindings through the catalog" 1 "$RC" "chuggy-ui-terminal-reaches-a-closed-roster:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/copy" "$R/ui/chuggy-ui/app/browser"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const nowMs = () => Date.now()' > "$R/ui/chuggy-ui/app/browser/ports.ts"
printf '%s\n' 'import { nowMs } from "../browser/ports.ts"' 'export const relay = nowMs' > "$R/ui/chuggy-ui/app/copy/relay.ts"
printf '%s\n' 'import { relay } from "./relay.ts"' 'export const text = () => relay()' > "$R/ui/chuggy-ui/app/copy/copyBundle.ts"
seal
check "the copy catalog may not REACH the browser's layer" 1 "$RC" "chuggy-ui-copy-reaches-only-decisions:"

fixture
mkdir -p "$R/ui/chuggy-ui/tools"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { readFileSync } from "node:fs"' 'export const read = readFileSync' > "$R/ui/chuggy-ui/tools/catalog.ts"
seal
check "the console's tooling may reach a module of Node's" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/chuggy-ui/tools" "$R/ui/chuggy-ui/test"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { readFileSync } from "node:fs"' 'export const read = readFileSync' > "$R/ui/chuggy-ui/tools/catalog.ts"
printf '%s\n' 'import { read } from "../tools/catalog.ts"' 'export const suite = () => read' > "$R/ui/chuggy-ui/test/catalog.test.ts"
seal
check "a console suite may not REACH a module of Node's through the tooling" 1 "$RC" "console-reaches-no-source:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/browser/ui"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const nowMs = () => Date.now()' > "$R/ui/chuggy-ui/app/browser/ports.ts"
printf '%s\n' 'import { nowMs } from "../ports.ts"' 'export const relay = nowMs' > "$R/ui/chuggy-ui/app/browser/ui/relay.ts"
printf '%s\n' 'import { relay } from "./relay.ts"' 'export const draw = () => relay()' > "$R/ui/chuggy-ui/app/browser/ui/Pill.ts"
seal
check "a primitive may not REACH a port" 1 "$RC" "chuggy-ui-primitives-reach-no-effect:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/browser/ui" "$R/ui/chuggy-ui/app/core"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const label = () => "Passed"' > "$R/ui/chuggy-ui/app/core/labels.ts"
printf '%s\n' 'import { label } from "../../core/labels.ts"' 'export const draw = () => label()' > "$R/ui/chuggy-ui/app/browser/ui/Pill.ts"
printf '%s\n' 'import { draw } from "./ui/Pill.ts"' 'export const page = () => draw()' > "$R/ui/chuggy-ui/app/browser/page.ts"
seal
check "a page may reach a primitive, and a primitive the decisions" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/chuggy-ui/app/browser/conversation"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { ThreadPrimitive } from "@assistant-ui/react"' 'export const draw = () => ThreadPrimitive' > "$R/ui/chuggy-ui/app/browser/conversation/Conversation.ts"
printf '%s\n' 'import { MessagePrimitive } from "@assistant-ui/react"' 'export const turn = () => MessagePrimitive' > "$R/ui/chuggy-ui/app/browser/ThreadPage.ts"
seal
check "a page may not read the conversation vendor itself" 1 "$RC" "chuggy-ui-conversation-owns-assistant-ui:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/browser/conversation"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'import { ThreadPrimitive } from "@assistant-ui/react"' 'export const draw = () => ThreadPrimitive' > "$R/ui/chuggy-ui/app/browser/conversation/Conversation.ts"
printf '%s\n' 'import { draw } from "./conversation/Conversation.ts"' 'export const page = () => draw()' > "$R/ui/chuggy-ui/app/browser/ThreadPage.ts"
seal
check "a page may mount the surface that names the vendor" 0 "$RC" "graph clean"

fixture
mkdir -p "$R/ui/chuggy-ui/app/browser/conversation" "$R/ui/chuggy-ui/app/browser/ui"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const nowMs = () => Date.now()' > "$R/ui/chuggy-ui/app/browser/ports.ts"
printf '%s\n' 'import { nowMs } from "../ports.ts"' 'export const relay = nowMs' > "$R/ui/chuggy-ui/app/browser/ui/relay.ts"
printf '%s\n' 'import { relay } from "../ui/relay.ts"' 'export const draw = () => relay()' > "$R/ui/chuggy-ui/app/browser/conversation/Conversation.ts"
seal
check "the surface may not REACH a port" 1 "$RC" "chuggy-ui-conversation-reaches-only-primitives:"

fixture
mkdir -p "$R/ui/chuggy-ui/app/browser/conversation" "$R/ui/chuggy-ui/app/browser/ui" "$R/ui/chuggy-ui/app/core"
printf '%s\n' 'export const x = 1' > "$R/src/domain/a.ts"
printf '%s\n' 'import { x } from "../src/domain/a.ts"' 'export const y = x' > "$R/test/a.test.ts"
printf '%s\n' 'export const label = () => "Answered"' > "$R/ui/chuggy-ui/app/core/labels.ts"
printf '%s\n' 'import { label } from "../../core/labels.ts"' 'export const draw = () => label()' > "$R/ui/chuggy-ui/app/browser/ui/Pill.ts"
printf '%s\n' 'import { draw } from "../ui/Pill.ts"' 'export const turn = () => draw()' > "$R/ui/chuggy-ui/app/browser/conversation/Conversation.ts"
seal
check "the surface may reach a primitive and the decisions" 0 "$RC" "graph clean"

contract_fixture() {
	fixture
	rm "$R/node_modules"
	mkdir -p "$R/node_modules/@chuggy" "$R/src/contract"
	ln -s "$ROOT/node_modules/.bin" "$R/node_modules/.bin"
	ln -s ../../src/contract "$R/node_modules/@chuggy/worker-contract"
	printf '%s\n' '{ "name": "fixture", "private": true, "type": "module", "workspaces": ["src/contract"] }' > "$R/package.json"
	printf '%s\n' '{ "name": "@chuggy/worker-contract", "type": "module", "exports": { "./wire": "./wire.ts" } }' > "$R/src/contract/package.json"
	printf '%s\n' 'export const wire = 1' > "$R/src/contract/wire.ts"
}

contract_fixture
mkdir -p "$R/src/interpreter"
printf '%s\n' 'import { wire } from "@chuggy/worker-contract/wire"' 'export const port = wire' > "$R/src/interpreter/port.ts"
printf '%s\n' 'import { port } from "../src/interpreter/port.ts"' 'export const z = port' > "$R/test/a.test.ts"
seal
check "the server may not name the contract by package" 1 "$RC" "source-names-the-contract-by-path:"

contract_fixture
mkdir -p "$R/ui/console"
printf '%s\n' 'import { wire } from "@chuggy/worker-contract/wire"' 'export const app = wire' > "$R/ui/console/app.ts"
seal
check "a console may not name the contract by package" 1 "$RC" "source-names-the-contract-by-path:"

done_ "check-boundaries.test.sh"
