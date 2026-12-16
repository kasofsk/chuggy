#!/bin/sh
set -eu
export LC_ALL=C

namespace=chuggy-git
repository=rig.git
sync_user=sync
operator_user=operator
worker_user=worker
mirror_user=mirror

for tool in kubectl git openssl base64 curl; do
	command -v "$tool" > /dev/null 2>&1 || {
		echo "seed: no $tool on PATH, so nothing was seeded" >&2
		exit 2
	}
done

root="$(git rev-parse --show-toplevel 2> /dev/null || true)"
if [ -z "$root" ]; then
	echo "seed: not a git checkout, so there is no repository content to push" >&2
	exit 2
fi
seed_tree="$root/deploy/rig/git/repo"
[ -d "$seed_tree" ] || {
	echo "seed: $seed_tree is missing, so there is nothing to push" >&2
	exit 2
}
hook_source="$root/deploy/rig/git/pre-receive.sh"
[ -f "$hook_source" ] || {
	echo "seed: $hook_source is missing, so no repository could be given its ref wall" >&2
	exit 2
}

ingress_host="$(kubectl -n "$namespace" get ingress git \
	-o jsonpath='{.spec.rules[0].host}' 2> /dev/null)"
if [ -z "$ingress_host" ]; then
	echo "seed: the git Ingress is not applied, so there is no host to push through" >&2
	exit 2
fi

secret_password() {
	password="$(kubectl -n "$namespace" get secret "$1" -o jsonpath='{.data.password}' | base64 -d)"
	if [ -z "$password" ]; then
		echo "seed: secret $1 has no password, so no credential can be read back from it" >&2
		exit 2
	fi
	printf '%s' "$password"
}

credential_digest() {
	printf '%s' "$1" | openssl sha1 -binary | openssl base64
}

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

minted=0
credential_token() {
	if kubectl -n "$namespace" get secret "$1" > /dev/null 2>&1; then
		token="$(secret_password "$1")"
		return 0
	fi
	token="$(openssl rand -hex 32)"
	(
		umask 077
		printf '%s' "$token" > "$work_dir/$1"
	)
	kubectl -n "$namespace" create secret generic "$1" \
		--from-literal=username="$2" \
		--from-file=password="$work_dir/$1" > /dev/null
	minted=1
	echo "seed: minted the $2 credential"
}

credential_token git-sync "$sync_user"
sync_token="$token"
credential_token git-operator "$operator_user"
operator_token="$token"
credential_token git-worker "$worker_user"
worker_token="$token"
credential_token git-mirror "$mirror_user"
mirror_token="$token"
if [ "$minted" -eq 0 ]; then
	echo "seed: reusing the existing credentials"
fi

readers="$sync_user:{SHA}$(credential_digest "$sync_token")
$operator_user:{SHA}$(credential_digest "$operator_token")
$worker_user:{SHA}$(credential_digest "$worker_token")
$mirror_user:{SHA}$(credential_digest "$mirror_token")"
writers="$operator_user:{SHA}$(credential_digest "$operator_token")
$worker_user:{SHA}$(credential_digest "$worker_token")
$mirror_user:{SHA}$(credential_digest "$mirror_token")"

kubectl -n "$namespace" create secret generic git-credentials \
	--from-literal=readers="$readers" \
	--from-literal=writers="$writers" \
	--dry-run=client -o yaml | kubectl apply -f - > /dev/null

if [ "$minted" -eq 1 ]; then
	kubectl -n "$namespace" rollout restart deployment/git > /dev/null
fi
kubectl -n "$namespace" rollout status deployment/git --timeout=180s

pod="$(kubectl -n "$namespace" get pod -l app.kubernetes.io/name=git \
	-o jsonpath='{.items[0].metadata.name}')"
kubectl -n "$namespace" exec -i "$pod" -- sh -c '
	set -eu
	repository="$1"
	if [ ! -d "/git/$repository" ]; then
		git init --bare -q "/git/$repository"
		git -C "/git/$repository" config http.receivepack true
		git -C "/git/$repository" symbolic-ref HEAD refs/heads/main
	fi
	hook="$(mktemp)"
	cat > "$hook"
	for repo in /git/*.git; do
		# Asked of git rather than inferred from what the directory contains: a
		# .git name is a convention and a hooks directory is a directory, and
		# the thing a hook is dispatched by is a bare repository. The audit
		# names its probe root `probe.git` and it is neither.
		[ "$(git -C "$repo" rev-parse --is-bare-repository 2> /dev/null || true)" \
			= true ] || continue
		mkdir -p "$repo/hooks"
		# Removed first because the installed mode carries no write bit.
		rm -f "$repo/hooks/pre-receive"
		cp "$hook" "$repo/hooks/pre-receive"
		chmod 0555 "$repo/hooks/pre-receive"
	done
	rm -f "$hook"
' sh "$repository" < "$hook_source"

"$root/deploy/rig/git/audit-credentials.sh"

remote="http://$operator_user@$ingress_host/$repository"
export SEED_TOKEN_FILE="$work_dir/token"
askpass="$work_dir/askpass"
(
	umask 077
	printf '%s' "$operator_token" > "$SEED_TOKEN_FILE"
	printf '#!/bin/sh\ncat "$SEED_TOKEN_FILE"\n' > "$askpass"
)
chmod 700 "$askpass"
export GIT_ASKPASS="$askpass"
export GIT_TERMINAL_PROMPT=0

git -c credential.helper= clone -q "$remote" "$work_dir/clone"
git -C "$work_dir/clone" rev-parse --verify --quiet HEAD > /dev/null \
	|| git -C "$work_dir/clone" symbolic-ref HEAD refs/heads/main
rm -rf "$work_dir/clone/deploy"
cp -R "$seed_tree/deploy" "$work_dir/clone/deploy"
git -C "$work_dir/clone" add -A
if git -C "$work_dir/clone" diff --cached --quiet; then
	echo "seed: $repository already carries this tree"
	exit 0
fi
git -C "$work_dir/clone" \
	-c user.name="$operator_user" \
	-c user.email="$operator_user@$ingress_host" \
	commit -qm "seed the rig's deploy directory"
git -C "$work_dir/clone" -c credential.helper= push -q origin HEAD:main
echo "seed: pushed $repository"
