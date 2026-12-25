#!/usr/bin/env bash
# Store screenshots (1080x1920, no banner).
PKG=com.anuragstpl.walkies
source "$(dirname "$0")/${SMOKE_HEAD:-head.sh}"
source "$(dirname "$0")/${STORE_HEAD:-store-head.sh}"
store_setup
for i in 1 2 3 4 5; do js "__g.autoPark()"; done
js "(async()=>{__g.go.title(); await new Promise(r=>setTimeout(r,1500)); return 'ok'})()"
sshot 1-title 1
js "__g.autoPark(2)"
sshot 2-drawing 0.5
js "__g.autoPark(-1, false)"
sshot 3-routes 0.5
js "(async()=>{await __park.go(); await new Promise(r=>setTimeout(r,1600)); return 'ok'})()"
sshot 4-walk 0
js "(async()=>{await new Promise(r=>setTimeout(r,4000)); return 'ok'})()"
sshot 5-results 1
js "(async()=>{__g.go.pack(); await new Promise(r=>setTimeout(r,1500)); return 'ok'})()"
sshot 6-dogs 1
finish
