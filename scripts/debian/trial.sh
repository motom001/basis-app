#!/usr/bin/env bash
# Tries the Debian package of an app on a fresh computer: a container with systemd (Dockerfile beside this file).
#
#   scripts/debian/trial.sh <debian-13 | ubuntu-24.04> <new.deb> [<old.deb>]
#
# Installs the old package, updates to the new one, starts the computer anew, removes, purges and installs again.
# Settings, data and the choice of the admin have to stay. Without an old package the new one is packed again with
# a lower version, which tries the way of the update all the same.
# TRIAL_DOCKER: further arguments for docker build and docker run, such as "--network host".
set -euo pipefail
system=${1:?the system: debian-13 or ubuntu-24.04}
new=$(readlink -f "${2:?the package}")
old=${3:+$(readlink -f "$3")}
here=$(cd "$(dirname "$0")" && pwd)
read -r -a docker_args <<< "${TRIAL_DOCKER:-}"
computer=debian-trial-$$
image=debian-trial:$system
work=$(mktemp -d)
trap 'docker rm -f "$computer" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

on() { docker exec "$computer" sh -c "$1"; }
fail() {
  echo "::error::$system: $*"
  docker exec "$computer" journalctl --no-pager -n 60 -o cat -u "$package" 2>&1 | sed 's/^/  /' || true
  exit 1
}
ok() { echo "✓ $system: $*"; }

package=$(dpkg-deb -f "$new" Package)
dpkg-deb -x "$new" "$work/new"
unit="$work/new/usr/lib/systemd/system/$package.service"
setting=$(sed -n 's/^Environment="\([A-Z0-9_]*_PORT\)=.*/\1/p' "$unit" | head -n 1)
port=$(sed -n "s/^Environment=\"${setting}=\([0-9]*\)\"/\1/p" "$unit")
data=/var/lib/$package
settings=/etc/$package/$package.env
version_new=$(dpkg-deb -f "$new" Version)

if [ -z "$old" ]; then
  dpkg-deb -R "$new" "$work/again"
  sed -i "s/^Version: .*/Version: ${version_new}~before/" "$work/again/DEBIAN/control"
  old="$work/old.deb"
  dpkg-deb --root-owner-group -Zxz -z1 --build "$work/again" "$old" >/dev/null
fi
version_old=$(dpkg-deb -f "$old" Version)
dpkg --compare-versions "$version_new" gt "$version_old" || fail "$version_new is not newer than $version_old"

# Waits until the app says that it runs, at the given port.
runs() {
  for _ in $(seq 1 60); do
    if on "/usr/lib/$package/node -e '
      fetch(\"http://127.0.0.1:$1/api/status\").then((r) => r.json())
        .then((s) => process.exit(s.state === \"running\" ? 0 : 1), () => process.exit(1))'" 2>/dev/null; then
      return 0
    fi
    sleep 2
  done
  fail "the app does not say at port $1 that it runs"
}
is() { on "dpkg-query -W -f='\${Version}' $package"; }
# What is in the data folder; the keys with their check sums, because a new key would lock the data.
listed() { on "cd $data && find . -type f ! -name '*-wal' ! -name '*-shm' ! -name '*-journal' | sort"; }
keys() { on "cd $data && find . -type f -name '*.key' -exec sha256sum {} + | sort"; }
kept() {
  listed > "$work/now"
  missing=$(comm -23 "$work/before" "$work/now")
  [ -z "$missing" ] || fail "$1: files of the data are gone: $missing"
  [ "$(keys)" = "$keys_before" ] || fail "$1: the keys in the data are others"
}
install() { on "apt-get install -y -qq /root/trial-$1.deb" > "$work/log" 2>&1 || { cat "$work/log"; fail "apt install ($1)"; }; }
booted() {
  for _ in $(seq 1 60); do
    case "$(on 'systemctl is-system-running 2>/dev/null' || true)" in running | degraded) return 0 ;; esac
    sleep 1
  done
  docker logs "$computer" 2>&1 | tail -n 20
  fail "systemd does not start"
}

docker build -q "${docker_args[@]}" -t "$image" --target "$system" "$here" >/dev/null
docker run -d --name "$computer" "${docker_args[@]}" --privileged --cgroupns=host \
  -v /sys/fs/cgroup:/sys/fs/cgroup:rw --tmpfs /run --tmpfs /run/lock "$image" >/dev/null
booted
docker cp -q "$old" "$computer:/root/trial-old.deb"
docker cp -q "$new" "$computer:/root/trial-new.deb"
on "apt-get update -qq"

install old
runs "$port"
on "systemctl is-enabled -q $package" || fail "the service does not start with the computer"
pid=$(on "systemctl show -p MainPID --value $package")
[ "$(on "stat -c %U /proc/$pid")" = "$package" ] || fail "the app does not run as its own user"
on "grep -q '^CapEff:[[:space:]]*0*\$' /proc/$pid/status && grep -q '^NoNewPrivs:[[:space:]]*1' /proc/$pid/status" \
  || fail "the app has rights it does not need"
[ "$(on "stat -c %U:%a $data")" = "$package:700" ] || fail "others can read the data folder"
[ -z "$(on "find $data ! -user $package")" ] || fail "something in the data folder belongs to somebody else"
[ -n "$(listed)" ] || fail "the app keeps nothing in $data; does it know the setting for its data folder?"
ok "installed $version_old; runs as user $package without further rights"

other=$((port + 1))
on "echo '$setting=$other' >> $settings && systemctl restart $package"
runs "$other"
listed > "$work/before"
keys_before=$(keys)
install new
[ "$(is)" = "$version_new" ] || fail "after the update it is $(is)"
runs "$other"
kept "update"
ok "updated to $version_new; setting and data are still there"

docker restart -t 30 "$computer" >/dev/null
booted
runs "$other"
kept "restart of the computer"
ok "runs again after the computer started anew"

on "systemctl disable -q --now $package"
install_again() { on "apt-get install -y -qq --reinstall /root/trial-new.deb" > "$work/log" 2>&1 || { cat "$work/log"; fail "installing again"; }; }
install_again
if on "systemctl is-enabled -q $package || systemctl is-active -q $package"; then
  fail "a service the admin turned off is on again after an update"
fi
on "systemctl enable -q --now $package"
runs "$other"
ok "a service that was turned off stays off on an update"

on "apt-get remove -y -qq $package" > "$work/log" 2>&1 || { cat "$work/log"; fail "apt remove"; }
if on "systemctl is-active -q $package"; then fail "the service still runs after apt remove"; fi
on "test ! -e /usr/lib/$package && test -f $settings" || fail "apt remove: program still there, or settings gone"
kept "apt remove"
on "apt-get purge -y -qq $package" > "$work/log" 2>&1 || { cat "$work/log"; fail "apt purge"; }
on "test ! -e /etc/$package" || fail "settings are still there after apt purge"
kept "apt purge"
install new
runs "$port"
on "systemctl is-enabled -q $package" || fail "installed again, the service does not start with the computer"
kept "installing again"
ok "removed and installed again with the same data"
