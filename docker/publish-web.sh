#!/bin/sh
# Puts the built frontend in /out/dist. The copy is finished before the swap, so the
# site is never served half-written, and the previous build stays in /out/dist.old.
set -eu
rm -rf /out/dist.new
cp -R /dist /out/dist.new
chmod -R a+rX /out/dist.new
rm -rf /out/dist.old
if [ -e /out/dist ]; then mv /out/dist /out/dist.old; fi
mv /out/dist.new /out/dist
echo "published the frontend to web/dist"
