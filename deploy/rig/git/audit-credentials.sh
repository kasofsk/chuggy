#!/bin/sh
set -eu
export LC_ALL=C

namespace=chuggy-git
repository=rig.git
probe_root=probe.git
probe="$probe_root/inner"
sync_user=sync
mirror_user=mirror

for tool in kubectl git curl base64; do
	command -v "$tool" > /dev/null 2>&1 || {
		echo "audit: no $tool on PATH, so the wall could not be probed" >&2
		exit 2
	}
done

here="$(cd "$(dirname "$0")" && pwd)"
hook="$here/pre-receive.sh"
if [ ! -f "$hook" ]; then
	echo "audit: $hook is missing, so the probe has no hook to exercise" >&2
	exit 2
fi

ingress_host="$(kubectl -n "$namespace" get ingress git \
	-o jsonpath='{.spec.rules[0].host}' 2> /dev/null)"
if [ -z "$ingress_host" ]; then
	echo "audit: the git Ingress is not applied, so there is no host to probe" >&2
	exit 2
fi

credential() {
	value="$(kubectl -n "$namespace" get secret "$1" \
		-o jsonpath='{.data.password}' 2> /dev/null | base64 -d)"
	if [ -z "$value" ]; then
		echo "audit: the $1 secret has no password, so there is nothing to probe with" >&2
		exit 2
	fi
	printf '%s' "$value"
}
sync_token="$(credential git-sync)"
mirror_token="$(credential git-mirror)"

pod="$(kubectl -n "$namespace" get pod -l app.kubernetes.io/name=git \
	-o jsonpath='{.items[0].metadata.name}' 2> /dev/null)"
if [ -z "$pod" ]; then
	echo "audit: no git pod, so there is nothing serving to probe" >&2
	exit 2
fi

work_dir="$(mktemp -d)"
attempted_refs=
cleanup() {
	rm -rf "$work_dir"
	kubectl -n "$namespace" exec "$pod" -- sh -c '
		repository="$1"
		probe_root="$2"
		shift 2
		rm -rf "/git/$probe_root"
		for ref in "$@"; do
			git -C "/git/$repository" update-ref -d "$ref"
		done
	' sh "$repository" "$probe_root" $attempted_refs > /dev/null 2>&1 || true
}
trap cleanup EXIT

(
	umask 077
	printf 'user = "%s:%s"\n' "$sync_user" "$sync_token" > "$work_dir/sync.curlrc"
	printf 'user = "%s:%s"\n' "$mirror_user" "$mirror_token" > "$work_dir/mirror.curlrc"
)

tip="$(kubectl -n "$namespace" exec -i "$pod" -- sh -c '
	set -eu
	rm -rf "/git/$2"
	git init --bare -q "/git/$1"
	git -C "/git/$1" config http.receivepack true
	git -C "/git/$1" config receive.denyNonFastForwards false
	git -C "/git/$1" symbolic-ref HEAD refs/heads/main
	wd="$(mktemp -d)"
	git init -q -b main "$wd"
	: > "$wd/seed"
	git -C "$wd" add seed
	git -C "$wd" -c user.name=probe -c user.email=probe@invalid commit -qm seed
	git -C "$wd" push -q "/git/$1" main
	rm -rf "$wd"
	cat > "/git/$1/hooks/pre-receive"
	chmod 0555 "/git/$1/hooks/pre-receive"
	git -C "/git/$1" rev-parse refs/heads/main
' sh "$probe" "$probe_root" < "$hook")"
if [ -z "$tip" ]; then
	echo "audit: could not stand up the probe repository" >&2
	exit 2
fi

rig_main_before="$(kubectl -n "$namespace" exec "$pod" -- sh -c '
	git -C "/git/$1" rev-parse --verify --quiet refs/heads/main || echo none
' sh "$repository")"

git init -q "$work_dir/pk"
git -C "$work_dir/pk" pack-objects --stdout < /dev/null > "$work_dir/empty.pack" 2> /dev/null

git init -q -b main "$work_dir/mirror"
: > "$work_dir/mirror/mirrored"
git -C "$work_dir/mirror" add mirrored
git -C "$work_dir/mirror" -c user.name=audit -c user.email=audit@invalid commit -qm mirrored
mirror_tip="$(git -C "$work_dir/mirror" rev-parse HEAD)"
printf 'HEAD\n' | git -C "$work_dir/mirror" pack-objects --revs --stdout \
	> "$work_dir/mirror.pack" 2> /dev/null

zero=0000000000000000000000000000000000000000
findings=0

push_body() {
	printf '%s %s %s\000report-status\n' "$1" "$2" "$3" > "$work_dir/cmd"
	len=$(($(wc -c < "$work_dir/cmd") + 4))
	printf '%04x' "$len" > "$work_dir/body"
	cat "$work_dir/cmd" >> "$work_dir/body"
	printf '0000' >> "$work_dir/body"
	cat "$4" >> "$work_dir/body"
}

attempt() {
	label="$1"
	url="$2"
	ref="$3"
	attempted_refs="$attempted_refs $ref"
	push_body "$zero" "$tip" "$ref" "$work_dir/empty.pack"

	code="$(curl -s -o /dev/null -w '%{http_code}' \
		-K "$work_dir/sync.curlrc" -X POST \
		-H 'Content-Type: application/x-git-receive-pack-request' \
		--data-binary "@$work_dir/body" "http://$ingress_host$url" || true)"

	case "$code" in
	401 | 403) verdict="refused ($code)" ;;
	'' | 000 | 5??)
		echo "audit: $url answered ${code:-nothing}, so nothing was exercised" >&2
		exit 2
		;;
	*)
		verdict="AUTHENTICATED ($code)"
		findings=$((findings + 1))
		;;
	esac
	printf '  %-28s %-42s %s\n' "$label" "$url" "$verdict"
}

mirror_attempt() {
	label="$1"
	url="$2"
	want="$3"
	ref="$4"
	if [ "$ref" != refs/heads/main ]; then
		attempted_refs="$attempted_refs $ref"
	fi
	push_body "$5" "$mirror_tip" "$ref" "$work_dir/mirror.pack"

	code="$(curl -s -o "$work_dir/reply" -w '%{http_code}' \
		-K "$work_dir/mirror.curlrc" -X POST \
		-H 'Content-Type: application/x-git-receive-pack-request' \
		--data-binary "@$work_dir/body" "http://$ingress_host$url" || true)"

	case "$code" in
	200) ;;
	401 | 403)
		echo "audit: the mirror was refused at $url before the hook could decide;" >&2
		echo "audit: the pod is serving a writers file older than this run" >&2
		exit 2
		;;
	*)
		echo "audit: $url answered ${code:-nothing}, so nothing was exercised" >&2
		exit 2
		;;
	esac

	reason="$(sed -n "s|.*ng $ref ||p" "$work_dir/reply" | head -n 1)"
	case "$want" in
	ok) needle="ok $ref" ;;
	*) needle="ng $ref pre-receive hook declined" ;;
	esac
	if grep -qaF "$needle" "$work_dir/reply"; then
		case "$want" in
		ok) verdict="accepted" ;;
		*) verdict="refused by the hook" ;;
		esac
	else
		case "$want" in
		ok) verdict="REFUSED — the one branch this credential is for" ;;
		*) verdict="NOT REFUSED BY THE HOOK (${reason:-accepted})" ;;
		esac
		findings=$((findings + 1))
	fi
	printf '  %-28s %-42s %s\n' "$label" "$url" "$verdict"
}

echo "audit: the read credential must be refused a push at every /git-receive-pack:"
attempt "plain endpoint (control)" "/$repository/git-receive-pack" "refs/heads/audit-control"
attempt "nested path" "/$probe/git-receive-pack" "refs/heads/audit-nested"
attempt "percent-encoded service" "/$probe/git-receive-pack?service=git%2Dreceive%2Dpack" "refs/heads/audit-percent"
attempt "duplicated service" "/$probe/git-receive-pack?service=git-upload-pack&service=git-receive-pack" "refs/heads/audit-dup"

echo "audit: the mirror credential must be held to main, and off $repository:"
mirror_attempt "main on the probe" "/$probe/git-receive-pack" ok "refs/heads/main" "$tip"
mirror_attempt "another ref on the probe" "/$probe/git-receive-pack" ng "refs/heads/audit-mirror" "$zero"
mirror_attempt "main on $repository" "/$repository/git-receive-pack" ng "refs/heads/main" "$mirror_tip"

state="$(kubectl -n "$namespace" exec "$pod" -- sh -c '
	for repo in "$1" "$2"; do
		git -C "/git/$repo" for-each-ref --format="created $repo %(refname)" \
			"refs/heads/audit-*" 2> /dev/null || true
	done
	printf "probe main %s\n" \
		"$(git -C "/git/$1" rev-parse --verify --quiet refs/heads/main || echo none)"
	printf "rig main %s\n" \
		"$(git -C "/git/$2" rev-parse --verify --quiet refs/heads/main || echo none)"
' sh "$probe" "$repository")"

created="$(printf '%s\n' "$state" | grep '^created ' || true)"
if [ -n "$created" ]; then
	echo "audit: an attempt created a ref on the server:" >&2
	echo "$created" >&2
	findings=$((findings + 1))
fi
if [ "$(printf '%s\n' "$state" | sed -n 's/^probe main //p')" != "$mirror_tip" ]; then
	echo "audit: the mirror's push at $probe's main did not land, so nothing here" >&2
	echo "audit: has shown that this credential can do the one thing it is for" >&2
	findings=$((findings + 1))
fi
rig_main_after="$(printf '%s\n' "$state" | sed -n 's/^rig main //p')"
if [ "$rig_main_after" != "$rig_main_before" ]; then
	echo "audit: $repository's default branch MOVED during this run:" >&2
	echo "audit: $rig_main_before -> $rig_main_after" >&2
	findings=$((findings + 1))
fi

if [ "$findings" -ne 0 ]; then
	echo "audit: the wall does not hold — see the findings above" >&2
	exit 1
fi
echo "audit: the reader was refused at every endpoint, the mirror everywhere but"
echo "audit: $probe's main, and $repository's default branch did not move — the wall holds"
