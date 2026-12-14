#!/bin/bash
# SKYFLICK booth relay. Run from a terminal: ./start-booth.sh   Needs Java 21 or newer: https://adoptium.net
cd "$(dirname "$0")" || exit 1
if ! command -v java >/dev/null 2>&1; then
  echo "Java was not found on this laptop."
  echo "Install Java 21 from https://adoptium.net and start this again."
  read -r -p "Press Enter to close. "
  exit 1
fi
# Optional keys. Take away the "#" and put in your own words:
# export SKYFLICK_STATION_KEY=change-me
# export SKYFLICK_STAFF_KEY=change-me-too
java -jar skyflick-relay.jar --port 8090 --web web --data skyflick-scores.jsonl
echo
echo "The relay has stopped. If the lines above mention UnsupportedClassVersionError, this laptop has an"
echo "older Java: install Java 21 from https://adoptium.net and start this again."
read -r -p "Press Enter to close. "
