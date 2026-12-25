#!/usr/bin/env bash
# Smoke test on an emulator: draw one route, then whole parks with the autopilot (parks 1-4),
# my dogs, back to the title.
PKG=com.anuragstpl.walkies
source "$(dirname "$0")/${SMOKE_HEAD:-head.sh}"
shot 01-title
connect
js "JSON.stringify({banner: getComputedStyle(document.documentElement).getPropertyValue('--banner'), top: getComputedStyle(document.documentElement).getPropertyValue('--top'), text: __g.text().slice(0,60)})"
js "__g.autoPark(1)"
shot 02-drawing
js "__g.autoPark()"
shot 03-results
js "__g.autoPark()"
js "__g.autoPark()"
js "__g.autoPark(-1, false)"
shot 04-park4
js "__g.autoPark()"
shot 05-results4
js "(async()=>{__g.go.pack(); await new Promise(r=>setTimeout(r,1500)); return __g.text().slice(0,160)})()"
shot 06-pack
js "(async()=>{__g.go.title(); await new Promise(r=>setTimeout(r,1500)); return __g.core('state',{})})()"
shot 07-title
finish
