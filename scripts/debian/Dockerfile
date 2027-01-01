# Fresh computers for the trial of a Debian package (trial.sh): the system as installed, with systemd as first
# process. Both stages are the same but for the system; Dependabot keeps the digests up to date.
FROM debian:13@sha256:db311a288aef4e4e0a3c2c1de9a948150774c7a16ac449fc117c899faff8902c AS debian-13
ENV container=docker DEBIAN_FRONTEND=noninteractive
# The images forbid starting services (policy-rc.d); a real computer does not. No fixed versions: the trial wants
# the system as people get it today.
# hadolint ignore=DL3008
RUN apt-get update \
  && apt-get install -y --no-install-recommends systemd systemd-sysv dbus ca-certificates \
  && rm -rf /var/lib/apt/lists/* /usr/sbin/policy-rc.d
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]

FROM ubuntu:26.04@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd AS ubuntu-24.04
ENV container=docker DEBIAN_FRONTEND=noninteractive
# As above.
# hadolint ignore=DL3008
RUN apt-get update \
  && apt-get install -y --no-install-recommends systemd systemd-sysv dbus ca-certificates \
  && rm -rf /var/lib/apt/lists/* /usr/sbin/policy-rc.d
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
