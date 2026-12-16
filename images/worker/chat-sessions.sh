#!/bin/sh
set -eu
export LC_ALL=C

refuse() {
	echo "chat sessions: $*" >&2
	exit 1
}

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

/opt/chuggy/bin/node --input-type=module --eval '
  import { chatSessionHome, chatSessionUidCount, chatSessionUidFirst, chatSessionsDirectory }
    from "/opt/chuggy/lib/chuggy/chatSession.mjs";
  console.log(`${chatSessionUidFirst} ${chatSessionUidCount} ${chatSessionsDirectory}`);
  for (let uid = chatSessionUidFirst; uid < chatSessionUidFirst + chatSessionUidCount; uid++)
    console.log(`${uid} ${chatSessionHome(chatSessionsDirectory, uid)}`);
' >"$scratch/sessions.txt" || refuse "the core did not name its session users"
read -r first count sessions <"$scratch/sessions.txt"
last="$((first + count - 1))"
echo "chat sessions: users $first to $last, homes under $sessions"
tail -n +2 "$scratch/sessions.txt" >"$scratch/homes.txt"
while read -r uid home; do
	groupadd --gid "$uid" "chat-$uid" ||
		refuse "could not make the group chat-$uid"
	useradd --uid "$uid" --gid "$uid" --no-create-home --no-log-init \
		--home-dir "$home" --shell /bin/bash "chat-$uid" ||
		refuse "could not make the user chat-$uid"
done <"$scratch/homes.txt"
name="$(setpriv --reuid "$last" --regid "$last" --clear-groups id -un)" ||
	refuse "setpriv could not run as the last session user"
[ "$name" = "chat-$last" ] ||
	refuse "the last session user is named $name, not chat-$last"
prlimit --version || refuse "prlimit did not run"

[ "$(command -v chuggy)" = /opt/chuggy/path/chuggy ] ||
	refuse "chuggy on PATH is $(command -v chuggy || echo nothing)"
[ "$(ls -A /opt/chuggy/path)" = chuggy ] ||
	refuse "/opt/chuggy/path holds more than chuggy"
status=0
setpriv --reuid "$last" --regid "$last" --clear-groups \
	env -i PATH="$PATH" chuggy read_ticket >"$scratch/chuggy.out" 2>&1 || status=$?
if [ "$status" != 2 ] || ! grep -q ' unset' "$scratch/chuggy.out"; then
	cat "$scratch/chuggy.out" >&2
	refuse "chuggy on PATH exited $status"
fi
