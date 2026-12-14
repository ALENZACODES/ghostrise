#!/usr/bin/env bash
# Builds dist/ghostrise-booth.zip: everything a booth laptop needs, with nothing to compile at the venue.
# Needs a JDK 21 and zip (or python3). Run from anywhere:  bash tools/build_kit.sh
set -euo pipefail
cd "$(dirname "$0")/.."
kit=dist/ghostrise-booth
rm -rf dist && mkdir -p "$kit/web" dist/classes
javac --release 21 -d dist/classes $(find server/src -name '*.java')
printf 'Main-Class: dev.ghostrise.relay.Relay\n' > dist/manifest.txt
jar --create --file "$kit/ghostrise-relay.jar" --manifest dist/manifest.txt -C dist/classes .
cp index.html board.html sw.js manifest.webmanifest icon.svg "$kit/web/"
cp -r css js "$kit/web/"
cp booth/start-booth.bat booth/start-booth.command booth/start-booth.sh BOOTH.md LICENSE "$kit/"
chmod +x "$kit/start-booth.command" "$kit/start-booth.sh"
if command -v zip > /dev/null; then
  (cd dist && zip -q -r ghostrise-booth.zip ghostrise-booth)
else
  (cd dist && python3 -m zipfile -c ghostrise-booth.zip ghostrise-booth)
fi
echo "Built dist/ghostrise-booth.zip"
