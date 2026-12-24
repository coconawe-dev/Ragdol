#!/bin/bash
# usage: qa/run.sh <script.mjs>
cd "$(dirname "$0")/.."
export PATH=/workspace/.node/bin:$PATH
export PLAYWRIGHT_BROWSERS_PATH=/workspace/.headless/browsers
export LD_LIBRARY_PATH=/workspace/.headless/libs/all/usr/lib/x86_64-linux-gnu:/workspace/.headless/libs/all/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH}
python3 -m http.server 8877 --bind 127.0.0.1 >/tmp/ragdol-server.log 2>&1 &
SP=$!
sleep 0.6
node "$1"
RC=$?
kill $SP 2>/dev/null
exit $RC
