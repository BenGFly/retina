#!/usr/bin/env bash
# Ubuntu noble. Extract the headers matching the runtime already on the host.
set -euo pipefail
cd "$(dirname "$0")"
export TMPDIR="$PWD"
mkdir -p headers
for pair in libavutil-dev:libavutil58 libswscale-dev:libswscale7 libavcodec-dev:libavcodec60; do
    pkg=${pair%:*}
    version=$(dpkg-query -W -f='${Version}' "${pair#*:}")
    meta=$(apt-cache show "$pkg=$version")
    filename=$(awk '/^Filename:/ {print $2; exit}' <<< "$meta")
    sum=$(awk '/^SHA256:/ {print $2; exit}' <<< "$meta")
    test -n "$filename" && test -n "$sum"
    archive="headers/${filename##*/}"
    if [[ ! -f "$archive" ]] || ! echo "$sum  $archive" | sha256sum --check --status; then
        curl -q --fail --location --silent --show-error --connect-timeout 8 --max-time 60 --retry 2 -o "$archive" "https://archive.ubuntu.com/ubuntu/$filename"
    fi
    echo "$sum  $archive" | sha256sum --check
    dpkg-deb --fsys-tarfile "$archive" | tar -xf - -C headers ./usr/include
done
printf 'headers_ok\n'
