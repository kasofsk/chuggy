#!/bin/sh

ci_select_init() {
	CI_SELECT_MODE=full
	CI_CHANGED_FILES=""
	CI_CHANGED_CODE=""
	CI_MERGE_BASE=""
	CI_SEQUENCER_CHANGED=0

	if [ "${CHUG_CI_FULL:-0}" = "1" ]; then
		CI_SELECT_REASON="CHUG_CI_FULL=1"
		return 0
	fi

	base="${CHUG_CI_BASE:-}"
	if [ -z "$base" ] && [ -n "${GITHUB_BASE_REF:-}" ]; then
		base="origin/$GITHUB_BASE_REF"
	fi
	if [ -z "$base" ]; then
		if git rev-parse --verify origin/main >/dev/null 2>&1; then
			base=origin/main
		elif git rev-parse --verify main >/dev/null 2>&1; then
			base=main
		else
			CI_SELECT_REASON="no default base ref"
			return 0
		fi
	fi

	merge_base="$(git merge-base "$base" HEAD 2>/dev/null || true)"
	if [ -z "$merge_base" ]; then
		CI_SELECT_REASON="base ref $base cannot be resolved"
		return 0
	fi

	CI_MERGE_BASE="$merge_base"
	if ! CI_CHANGED_FILES="$(ci_changed_list 2>/dev/null)"; then
		CI_CHANGED_FILES=""
		CI_SELECT_REASON="the change since $merge_base cannot be listed"
		return 0
	fi
	CI_CHANGED_FILES="$(printf '%s\n' "$CI_CHANGED_FILES" | sort -u | sed '/^$/d')"
	if printf '%s\n' "$CI_CHANGED_FILES" | grep -q '^"'; then
		CI_CHANGED_FILES=""
		CI_SELECT_REASON="a changed path's name cannot be read as a line"
		return 0
	fi
	CI_SELECT_MODE=changed
	CI_SELECT_REASON="changes since $merge_base"
	CI_CHANGED_CODE="$(printf '%s\n' "$CI_CHANGED_FILES" | grep -v '\.md$' || true)"
	if [ -n "$CI_CHANGED_FILES" ] && ci_changed_within .chug/tasks/ci.sh .chug/tasks/_ci-select.sh; then
		CI_SEQUENCER_CHANGED=1
	fi
}

ci_changed_list() {
	git -c core.quotePath=false diff --name-only --no-renames "$CI_MERGE_BASE" HEAD -- "$@" &&
		git -c core.quotePath=false diff --name-only --no-renames -- "$@" &&
		git -c core.quotePath=false diff --cached --name-only --no-renames -- "$@" &&
		git -c core.quotePath=false ls-files --others --exclude-standard -- "$@"
}

ci_changed_within() {
	if [ "$CI_SELECT_MODE" = changed ] && ci_literal "$@"; then
		ci_changed_among "$CI_CHANGED_FILES" "$@"
		return
	fi
	ci_within="$(ci_changed_list "$@" 2>/dev/null)" || return 0
	[ -n "$ci_within" ]
}

ci_literal() {
	[ "$#" -gt 0 ] || return 1
	for ci_spec do
		case "$ci_spec" in '' | :* | *[*?[\\]*) return 1 ;; esac
	done
}
ci_changed_among() {
	[ -n "$1" ] || return 1
	ci_among="$1"
	shift
	printf '%s\n' "$ci_among" | awk '
		BEGIN {
			for (i = 1; i < ARGC; i++) {
				spec = ARGV[i]
				sub(/\/+$/, "", spec)
				specs[i] = spec
				delete ARGV[i]
			}
		}
		{
			for (i in specs) {
				if (specs[i] == "." || $0 == specs[i] || index($0, specs[i] "/") == 1) { found = 1; exit }
			}
		}
		END { exit found ? 0 : 1 }' "$@"
}

ci_code() {
	for ci_spec do CI_INPUTS_CODE="$CI_INPUTS_CODE$ci_spec
"; done
}
ci_text() {
	for ci_spec do CI_INPUTS_TEXT="$CI_INPUTS_TEXT$ci_spec
"; done
}
ci_packages() {
	for ci_spec do CI_INPUTS_PACKAGES="$CI_INPUTS_PACKAGES$ci_spec
"; done
}
ci_probes() {
	for ci_spec do CI_INPUTS_PROBES="$CI_INPUTS_PROBES$ci_spec
"; done
}
ci_node_looks() {
	for ci_dir do ci_probes "$ci_dir/node_modules" "$ci_dir/package.json"; done
}
ci_compiler_looks() {
	for ci_dir do ci_probes "$ci_dir/tsconfig.json"; done
}
ci_install() { CI_INPUTS_INSTALL=1; }
ci_tree() { CI_INPUTS_TREE=1; }

ci_imports() {
	ci_imports_dirs=""
	ci_imports_entries=""
	ci_imports_into=dirs
	for ci_spec do
		if [ "$ci_spec" = "--" ]; then
			ci_imports_into=entries
		elif [ "$ci_imports_into" = dirs ]; then
			ci_imports_dirs="$ci_imports_dirs$ci_spec
"
		else
			ci_imports_entries="$ci_imports_entries$ci_spec
"
		fi
	done
	set -f
	ci_graph_roots_add $ci_imports_dirs $ci_imports_entries
	set +f
	[ "${CI_GRAPH_COLLECTING:-0}" = 1 ] && return 0
	CI_INPUTS_WITHIN="$CI_INPUTS_WITHIN$ci_imports_dirs"
	ci_code .chug/tasks/_import-graph.sh .dependency-cruiser.cjs tsconfig.json
	ci_packages dependency-cruiser
	[ "${CI_INPUTS_SELECTING:-0}" = 1 ] && [ -z "$CI_CHANGED_CODE" ] && return 0
	if ci_imports_read; then
		CI_INPUTS_CODE="$CI_INPUTS_CODE$ci_imports_read"
	else
		CI_INPUTS_UNREAD="$ci_imports_why"
		ci_tree
		ci_code .
	fi
}

ci_ambient() {
	CI_INPUTS_AMBIENT=1
	if ! ci_ambient_held="$(
		git -c core.quotePath=false grep -l -E "$ci_ambient_declares" -- \
			'*.ts' '*.tsx' '*.mts' '*.cts' 2>/dev/null || [ "$?" = 1 ]
	)" || ! ci_ambient_typed="$(git -c core.quotePath=false ls-files -- '*.d.ts' 2>/dev/null)"; then
		ci_tree
		ci_code .
		return 0
	fi
	ci_ambient_held="$(printf '%s\n%s\n' "$ci_ambient_held" "$ci_ambient_typed" | sed '/^$/d' | sort -u)"
	[ -z "$ci_ambient_held" ] || CI_INPUTS_CODE="$CI_INPUTS_CODE$ci_ambient_held
"
}
ci_ambient_declares='declare[[:space:]]+(global|module)([^[:alnum:]_$]|$)'

ci_manifests() { ci_code ':(glob)**/package.json'; }

ci_toolchain() {
	ci_code package.json package-lock.json tsconfig.json eslint.config.js \
		.prettierrc.json .dependency-cruiser.cjs
	ci_install
}

ci_unit_harness() {
	ci_code .chug/tasks/check-source.sh .chug/tasks/_test-timeout.sh .chug/tasks/_unit-suites.sh \
		.chug/tasks/_import-graph.sh scripts/unit-outcomes.ts
	ci_toolchain
}

ci_unit_listed() {
	[ -r ./.chug/tasks/_unit-suites.sh ] || return 1
	. ./.chug/tasks/_unit-suites.sh
	unit_suites_list || return 1
	[ -n "$unit_suites" ]
}

ci_unit_roots() {
	ci_unit_listed || return 0
	for ci_suite in $unit_suites; do
		ci_graph_roots_add "${ci_suite%%/*}"
	done
}

ci_unit_partition() {
	CI_UNIT_CLOSED=""
	CI_UNIT_OPEN=""
	CI_UNIT_WHY=""
	ci_unit_listed || return 1
	CI_UNIT_OPEN="$unit_suites"
	ci_graph_build
	if [ "$CI_GRAPH_STATE" != built ]; then
		CI_UNIT_WHY="the import graph could not be computed: $CI_GRAPH_WHY"
		return 0
	fi
	ci_unit_answer="$CI_GRAPH_DIR/units"
	if [ ! -f "$ci_unit_answer/verdicts" ]; then
		rm -rf "$ci_unit_answer.part"
		if ! mkdir -p "$ci_unit_answer.part" ||
			! printf '%s\n' "$unit_suites" |
			ci_graph_ask suites "$CI_GRAPH_DIR/graph.json" "$ci_unit_answer.part" 2>"$ci_unit_answer.err" ||
			! mv "$ci_unit_answer.part" "$ci_unit_answer"; then
			CI_UNIT_WHY="the import graph cannot be believed: $(tail -n 1 "$ci_unit_answer.err" 2>/dev/null)"
			return 0
		fi
	fi
	CI_UNIT_CLOSED="$(awk -F '\t' '$1 == "closed" { print $2 }' "$ci_unit_answer/verdicts")"
	CI_UNIT_OPEN="$(awk -F '\t' '$1 == "open" { print $2 }' "$ci_unit_answer/verdicts")"
}

ci_inputs() {
	CI_INPUTS_CODE=""
	CI_INPUTS_TEXT=""
	CI_INPUTS_PROBES=""
	CI_INPUTS_PACKAGES=""
	CI_INPUTS_INSTALL=0
	CI_INPUTS_TREE=0
	CI_INPUTS_WITHIN=""
	CI_INPUTS_AMBIENT=0
	CI_INPUTS_UNREAD=""
	ci_declare "$1"
}

ci_declare() {
	case "$1" in
	doc-lint | check-figures | check-paths | check-shell-quoting | check-console-sheets | check-gates)
		ci_tree
		ci_text .
		;;
	check-duplication | source-static)
		ci_tree
		ci_code .
		;;
	check-roster)
		ci_tree
		ci_text .claude/settings.json CLAUDE.md .agents .codex .chug/tasks/check-roster.sh
		;;
	check-agent-lag)
		ci_code images/worker .chug/tasks/check-agent-lag.sh
		;;
	check-boundaries)
		ci_tree
		ci_code src test scripts ui .chug/tasks/check-boundaries.sh
		ci_toolchain
		;;
	source-unit)
		[ "${CI_GRAPH_COLLECTING:-0}" != 1 ] || ci_unit_roots
		ci_tree
		ci_code src test ui images scripts deploy model .chug/configurations \
			.chug/workloads .chug/actions tsconfig.contract.json tsconfig.contract-pack.json \
			.chug/tasks/check-console-sheets.sh
		ci_text deploy/rig/images/README.md .chug/actions/README.md .chug/prompts \
			.chug/tasks/review-change.md
		ci_unit_harness
		;;
	source-unit:*)
		if ci_unit_reached="$(cat "${CI_GRAPH_DIR:-}/units/reach/${1#source-unit:}" 2>/dev/null)" &&
			[ -n "$ci_unit_reached" ]; then
			CI_INPUTS_CODE="$CI_INPUTS_CODE$ci_unit_reached
"
			ci_node_looks $(printf '%s\n' "$ci_unit_reached" |
				awk -F/ '{ d = $1; for (i = 2; i < NF; i++) { print d; d = d "/" $i } if (NF > 1) print d }' |
				sort -u)
			ci_unit_harness
			case "$1" in *.linux.test.ts) ci_code images/worker/Dockerfile ;; esac
		else
			ci_declare source-unit
		fi
		;;
	check-console)
		ci_text ui
		ci_code src/contract test/fixtures/configurations .chug/configurations \
			scripts/console-policy.ts scripts/check-console-policy.ts images/chuggy-ui/nginx.conf package-lock.json \
			tsconfig.json .gitignore .prettierrc.json .prettierignore .chug/tasks/check-console.sh
		ci_probes .browserslistrc browserslist .editorconfig .npmrc .prettierrc package.yaml \
			lerna.json pnpm-workspace.yaml ':(glob).postcssrc*' ':(glob)postcss.config.*'
		ci_node_looks src
		ci_compiler_looks src
		ci_manifests
		ci_install
		;;
	check-console-colours)
		ci_code ui/chuggy-ui/app .chug/tasks/check-console-colours.sh
		;;
	check-console-copy)
		ci_code ui/chuggy-ui/app/copy ui/chuggy-ui/app/core/generated \
			ui/chuggy-ui/tools/copyCatalog.ts .chug/tasks/check-console-copy.sh
		ci_node_looks ui/chuggy-ui/tools ui/chuggy-ui
		ci_manifests
		ci_packages @fluent/syntax
		;;
	check-conformance)
		ci_code src/domain src/generated test/conformance test/domain test/itf test/golden \
			model .chug/tasks/check-conformance.sh
		ci_node_looks src
		ci_manifests
		ci_packages zod @kasofsk/chug-ticket-domain
		;;
	check-random)
		ci_code src/domain src/generated test/random test/conformance test/domain test/itf \
			model .chug/tasks/check-random.sh
		ci_node_looks src
		ci_manifests
		ci_packages zod @kasofsk/chug-ticket-domain
		;;
	check-postgres)
		ci_imports src test -- 'test/postgres/*.test.ts' .chug/tasks/postgres-databases.ts \
			src/roots/migrate.ts src/roots/provisionAgentSession.ts src/roots/provisionProjectAccess.ts \
			src/roots/nativeHttp.ts src/roots/controlPlane.ts src/adapters/postgres/pool.ts \
			test/postgres/schedulerRootPorts.ts
		ci_ambient
		ci_code deploy/rig/wipe-tickets.sql deploy/rig/postgres/postgres-roles.sql \
			src/roots/runnerReleases.json test/fixtures/fluxDeliveries \
			package.json tsconfig.json eslint.config.js ui/chuggy-ui/lint/houseRules.js .chug/tasks/_postgres.sh \
			.chug/tasks/postgres-databases.ts .chug/tasks/check-postgres.sh .chug/tasks/_test-timeout.sh
		ci_probes ':(glob)eslint.config.*' .eslintignore .eslintcache eslint-suppressions.json
		ci_node_looks .chug/tasks .chug
		ci_install
		;;
	check-queries)
		ci_imports src test scripts -- src/adapters/postgres src/roots/migrate.ts \
			.chug/tasks/postgres-databases.ts
		ci_ambient
		ci_code package.json tsconfig.json eslint.config.js ui/chuggy-ui/lint/houseRules.js \
			.chug/tasks/_postgres.sh .chug/tasks/postgres-databases.ts .chug/tasks/check-queries.sh
		ci_probes ':(glob)eslint.config.*' .eslintignore .eslintcache eslint-suppressions.json
		ci_node_looks .chug/tasks .chug
		ci_install
		;;
	check-keto)
		ci_imports src test -- 'test/keto/*.test.ts' .chug/tasks/postgres-databases.ts \
			src/roots/provisionAccessDefaults.ts src/roots/provisionProjectAccess.ts \
			src/roots/provisionAgentSession.ts
		ci_code .chug/tasks/keto package.json .chug/tasks/_keto.sh \
			.chug/tasks/_postgres.sh .chug/tasks/postgres-databases.ts .chug/tasks/check-keto.sh \
			.chug/tasks/_test-timeout.sh
		ci_node_looks .chug/tasks .chug
		ci_install
		;;
	check-spicedb)
		ci_imports src test -- 'test/spicedb/*.test.ts' src/roots/provisionAccessDefaults.ts \
			src/roots/provisionProjectAccess.ts src/roots/accessPlane.ts src/roots/provisionSpicedbCopy.ts \
			src/roots/provisionSpicedbSchema.ts
		ci_code src/adapters/spicedb test/spicedb .chug/tasks/check-spicedb.sh .chug/tasks/check-spicedb.test.sh \
			images/worker/Dockerfile .chug/tasks/_spicedb.sh .chug/tasks/_keto.sh .chug/tasks/keto \
			.chug/tasks/_test-timeout.sh package.json
		ci_packages @authzed/authzed-node
		;;
	check-model)
		ci_code ':(glob)model/**/*.qnt' .chug/tasks/check-model.sh
		ci_packages @informalsystems/quint @kasofsk/chug-ticket-domain
		;;
	check-model-api)
		ci_code ':(glob)model/**/*.qnt' scripts/generate-model-api.ts src/generated \
			src/domain/generated .chug/tasks/check-model-api.sh
		ci_node_looks scripts
		ci_manifests
		ci_packages @informalsystems/quint prettier @kasofsk/chug-ticket-domain
		;;
	.chug/tasks/ci.test.sh)
		ci_code "$1" .chug/tasks/ci.sh .chug/tasks/_ci-select.sh .chug/tasks/_import-graph.sh \
			.chug/tasks/_ignored-inputs.sh .chug/tasks/_installed-inputs.sh .chug/tasks/_probed-inputs.sh \
			.chug/tasks/_suite.sh .chug/tasks/_unit-suites.sh .chug/tasks/check-source.sh \
			.chug/tasks/_test-timeout.sh scripts/unit-outcomes.ts .dependency-cruiser.cjs tsconfig.json \
			justfile package.json
		ci_packages dependency-cruiser
		;;
	.chug/tasks/check-source.test.sh)
		ci_code "$1" .chug/tasks/check-source.sh .chug/tasks/_test-timeout.sh .chug/tasks/_suite.sh \
			.chug/tasks/_unit-suites.sh scripts/unit-outcomes.ts tsconfig.json tsconfig.contract.json \
			eslint.config.js ui/chuggy-ui/lint/houseRules.js .prettierrc.json .prettierignore package.json
		ci_install
		;;
	.chug/tasks/check-console.test.sh)
		ci_code "$1" .chug/tasks/check-console.sh .chug/tasks/_suite.sh
		ci_packages eslint
		;;
	.chug/tasks/check-boundaries.test.sh)
		ci_code "$1" .chug/tasks/check-boundaries.sh .chug/tasks/_suite.sh tsconfig.json \
			.dependency-cruiser.cjs package.json
		ci_install
		;;
	.chug/tasks/check-duplication.test.sh)
		ci_code "$1" .chug/tasks/check-duplication.sh .chug/tasks/_suite.sh .jscpd.json package.json
		ci_install
		;;
	.chug/tasks/check-conformance.test.sh | .chug/tasks/check-model-api.test.sh | \
		.chug/tasks/check-shell-quoting.test.sh | .chug/tasks/check-console-copy.test.sh)
		ci_suite_over="${1##*/}"
		ci_code "$1" .chug/tasks/_suite.sh
		ci_declare "${ci_suite_over%.test.sh}"
		;;
	.chug/tasks/check-random.test.sh)
		ci_code "$1" .chug/tasks/_suite.sh .chug/tasks/check-conformance.sh
		ci_imports src test -- 'test/random/*.test.ts' 'test/conformance/*.test.ts'
		ci_declare check-random
		;;
	.chug/tasks/emit-goldens.test.sh)
		ci_code "$1" .chug/tasks/emit-goldens.sh .chug/tasks/_suite.sh .gitignore .prettierignore
		ci_packages prettier
		ci_declare check-model
		;;
	.chug/tasks/check-keto.test.sh)
		ci_code "$1" .chug/tasks/check-keto.sh .chug/tasks/_keto.sh .chug/tasks/_postgres.sh \
			.chug/tasks/_gate-fixture.sh .chug/tasks/_suite.sh .chug/tasks/keto .chug/tasks/_test-timeout.sh
		;;
	.chug/tasks/check-spicedb.test.sh)
		ci_code "$1" .chug/tasks/check-spicedb.sh .chug/tasks/_spicedb.sh .chug/tasks/_keto.sh \
			.chug/tasks/_gate-fixture.sh .chug/tasks/_suite.sh .chug/tasks/keto .chug/tasks/_test-timeout.sh
		;;
	.chug/tasks/check-postgres.test.sh)
		ci_code "$1" "${1%.test.sh}.sh" .chug/tasks/_postgres.sh .chug/tasks/_gate-fixture.sh \
			.chug/tasks/_suite.sh .chug/tasks/_test-timeout.sh
		;;
	.chug/tasks/check-queries.test.sh)
		ci_code "$1" "${1%.test.sh}.sh" .chug/tasks/_postgres.sh .chug/tasks/_gate-fixture.sh \
			.chug/tasks/_suite.sh
		;;
	.chug/tasks/check-console-colours.test.sh)
		ci_code "$1" "${1%.test.sh}.sh" .chug/tasks/check-console-sheets.sh .chug/tasks/_suite.sh
		;;
	.chug/tasks/strip-comments.test.sh)
		ci_code "$1" "${1%.test.sh}.sh" .chug/tasks/strip-comments.ts .chug/tasks/strip-comments.scope.json \
			.chug/tasks/_suite.sh package.json
		ci_packages typescript prettier sh-syntax yaml @fluent/syntax lightningcss @informalsystems/quint
		;;
	.chug/tasks/*.test.sh) ci_code "$1" "${1%.test.sh}.sh" .chug/tasks/_suite.sh ;;
	.githooks/pre-commit.test.sh | .chug/hooks/pre-commit.test.sh)
		ci_code "$1" "${1%.test.sh}" "${1%pre-commit.test.sh}post-commit" .chug/tasks/strip-comments.sh \
			.chug/tasks/strip-comments.ts \
			.chug/tasks/strip-comments.scope.json .chug/tasks/_suite.sh package.json
		ci_packages typescript prettier sh-syntax yaml @fluent/syntax lightningcss
		;;
	images/worker/core.test.sh) ci_code "$1" images/worker/core.sh .chug/tasks/_suite.sh package.json ;;
	*.test.sh) ci_code "$1" "${1%.test.sh}.sh" .chug/tasks/_suite.sh ;;
	*)
		ci_tree
		ci_text .
		;;
	esac
}

ci_selected() {
	[ "$CI_SELECT_MODE" = "full" ] && return 0
	[ -n "$CI_CHANGED_FILES" ] || return 1
	CI_INPUTS_SELECTING=1
	ci_inputs "$1"
	CI_INPUTS_SELECTING=0
	ci_changed_listed "$CI_INPUTS_TEXT" ||
		ci_changed_listed "$CI_INPUTS_CODE" ':(exclude)*.md' ||
		ci_changed_listed "$CI_INPUTS_PROBES" ||
		ci_packages_moved ||
		ci_changed_unheld ||
		ci_changed_ambient
}

CI_GRAPH_STATE=""
CI_GRAPH_ROOTS=""
ci_graph_roots_add() {
	for ci_root do
		case "$ci_root" in */*\**) ci_root="${ci_root%/*}" ;; esac
		case "
$CI_GRAPH_ROOTS" in *"
$ci_root
"*) ;; *) CI_GRAPH_ROOTS="$CI_GRAPH_ROOTS$ci_root
" ;; esac
	done
}
ci_graph_roster() {
	CI_GRAPH_COLLECTING=1
	for ci_id do ci_inputs "$ci_id"; done
	CI_GRAPH_COLLECTING=0
}
ci_graph_build() {
	[ -z "$CI_GRAPH_STATE" ] || return 0
	CI_GRAPH_STATE=failed
	CI_GRAPH_WHY="no directory for it could be made"
	if [ -z "${CI_GRAPH_DIR:-}" ]; then
		CI_GRAPH_DIR="$(mktemp -d 2>/dev/null)" || return 0
	fi
	mkdir -p "$CI_GRAPH_DIR" 2>/dev/null || return 0
	if [ ! -f "$CI_GRAPH_DIR/graph.json" ] && [ ! -f "$CI_GRAPH_DIR/graph.err" ]; then
		set --
		for ci_root in $CI_GRAPH_ROOTS; do
			[ ! -e "$ci_root" ] || set -- "$@" "$ci_root"
		done
		if sh .chug/tasks/_import-graph.sh build "$CI_GRAPH_DIR/graph.part" "$@" \
			2>"$CI_GRAPH_DIR/graph.err"; then
			mv "$CI_GRAPH_DIR/graph.part" "$CI_GRAPH_DIR/graph.json" && rm -f "$CI_GRAPH_DIR/graph.err"
		fi
	fi
	if [ -f "$CI_GRAPH_DIR/graph.json" ]; then
		CI_GRAPH_STATE=built
	else
		CI_GRAPH_WHY="$(tail -n 1 "$CI_GRAPH_DIR/graph.err" 2>/dev/null)"
	fi
}

ci_graph_ask() { sh .chug/tasks/_import-graph.sh "$@"; }

ci_imports_read() {
	ci_graph_build
	if [ "$CI_GRAPH_STATE" != built ]; then
		ci_imports_why="the import graph could not be computed: $CI_GRAPH_WHY"
		return 1
	fi
	ci_imports_key="$(printf '%s--\n%s' "$ci_imports_dirs" "$ci_imports_entries" | cksum | tr ' ' '-')"
	ci_imports_answer="$CI_GRAPH_DIR/inputs.$ci_imports_key"
	if [ ! -f "$ci_imports_answer" ]; then
		ci_graph="$CI_GRAPH_DIR/graph.json"
		set -f
		if ! ci_reach="$(ci_graph_ask reach "$ci_graph" $ci_imports_entries 2>"$ci_imports_answer.err")"; then
			set +f
			ci_imports_why="the import graph cannot be believed: $(tail -n 1 "$ci_imports_answer.err")"
			return 1
		fi
		ci_untracked="$(printf '%s\n' "$ci_reach" | ci_graph_ask holds "$ci_graph" --untracked)" &&
			ci_unheld="$(git -c core.quotePath=false ls-files -- $ci_imports_dirs ':(exclude)*.md' |
				ci_graph_ask holds "$ci_graph" --not)" || {
			set +f
			ci_imports_why="the import graph could not be read"
			return 1
		}
		set +f
		if [ -n "$ci_untracked" ]; then
			ci_imports_why="the import graph reaches $(printf '%s\n' "$ci_untracked" | head -n 1), which git does not track"
			return 1
		fi
		printf '%s\n%s\n' "$ci_reach" "$ci_unheld" | sed '/^$/d' | sort -u >"$ci_imports_answer.part" &&
			mv "$ci_imports_answer.part" "$ci_imports_answer" || {
			ci_imports_why="the import graph's answer could not be kept"
			return 1
		}
	fi
	ci_imports_read="$(cat "$ci_imports_answer")
"
}

ci_changed_unheld() {
	[ -n "$CI_INPUTS_WITHIN" ] && [ -n "$CI_CHANGED_CODE" ] && [ -z "$CI_INPUTS_UNREAD" ] || return 1
	ci_unheld_changed="$(printf '%s\n' "$CI_CHANGED_FILES" | grep -v '\.md$' | while IFS= read -r ci_path; do
		for ci_dir in $CI_INPUTS_WITHIN; do
			case "$ci_path" in "$ci_dir"/*)
				printf '%s\n' "$ci_path"
				break
				;;
			esac
		done
	done | ci_graph_ask holds "$CI_GRAPH_DIR/graph.json" --not)" || return 0
	[ -n "$ci_unheld_changed" ]
}

ci_changed_ambient() {
	[ "$CI_INPUTS_AMBIENT" = 1 ] || return 1
	ci_ambient_changed="$(printf '%s\n' "$CI_CHANGED_FILES" | while IFS= read -r ci_path; do
		case "$ci_path" in
		*.d.ts) printf '%s\n' "$ci_path" ;;
		*.ts | *.tsx | *.mts | *.cts)
			if { [ -f "$ci_path" ] && grep -qE "$ci_ambient_declares" "$ci_path"; } ||
				git show "$CI_MERGE_BASE:$ci_path" 2>/dev/null | grep -qE "$ci_ambient_declares"; then
				printf '%s\n' "$ci_path"
			fi
			;;
		esac
	done)"
	[ -n "$ci_ambient_changed" ]
}

ci_changed_listed() {
	[ -n "$1" ] || return 1
	ci_listed="$1"
	ci_narrowed="${2:-}"
	set -f
	IFS='
'
	set -- $ci_listed
	unset IFS
	set +f
	if [ "$ci_narrowed" = ':(exclude)*.md' ] && [ "$CI_SELECT_MODE" = changed ] && ci_literal "$@"; then
		ci_changed_among "$CI_CHANGED_CODE" "$@"
		return
	fi
	[ -z "$ci_narrowed" ] || set -- "$@" "$ci_narrowed"
	ci_changed_within "$@"
}

ci_packages_moved() {
	if [ "$CI_INPUTS_INSTALL" = 1 ] || [ "$CI_INPUTS_TREE" = 1 ]; then
		ci_changed_within package-lock.json
		return
	fi
	[ -n "$CI_INPUTS_PACKAGES" ] || return 1
	ci_changed_within package-lock.json || return 1
	ci_lock_base="$(mktemp)" || return 0
	set -f
	if git show "$CI_MERGE_BASE:package-lock.json" >"$ci_lock_base" 2>/dev/null &&
		ci_before="$(sh .chug/tasks/_installed-inputs.sh --lock "$ci_lock_base" $CI_INPUTS_PACKAGES 2>/dev/null)" &&
		ci_after="$(sh .chug/tasks/_installed-inputs.sh --lock package-lock.json $CI_INPUTS_PACKAGES 2>/dev/null)"; then
		set +f
		rm -f "$ci_lock_base"
		[ "$ci_before" != "$ci_after" ]
		return
	fi
	set +f
	rm -f "$ci_lock_base"
	return 0
}

ci_gate_selected() {
	[ "$CI_SELECT_MODE" = "full" ] && return 0
	[ "$CI_SEQUENCER_CHANGED" = 1 ] && return 0
	ci_selected "$1"
}

ci_suite_selected() {
	ci_selected "$1"
}
