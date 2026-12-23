#!/bin/sh
# Turns out/1.html to out/10.html into the ten numbered pictures, five at a time. Run after build.mjs, from Git Bash.
cd "$(dirname "$0")/out" && D=$(pwd -W) && P=$(cygpath -m "$(mktemp -d)")
name() { printf 'settings-%03d-to-%03d.png' $(($1*10-9)) $(($1*10)); }
rm -f settings-*.png
for n in 1 2 3 4 5 6 7 8 9 10; do
  "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --user-data-dir="$P/$n" --window-size=1816,3246 --virtual-time-budget=4000 --screenshot="$D/$(name $n)" "file:///$D/$n.html" 2>/dev/null &
  [ $n = 5 ] && wait
done
wait
for n in 1 2 3 4 5 6 7 8 9 10; do test -s "$(name $n)" || { echo "no picture for page $n"; exit 1; }; done
