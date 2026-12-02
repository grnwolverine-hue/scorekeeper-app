#!/usr/bin/env python3
"""Patch the editable-locations feature into the minified staging Scorekeeper bundle.

Usage: python3 patch-staging.py <in index.html> <out index.html> <loc-bundle.js>

Minified names used (verified Dec 2, 2026 against staging commit 26761b1; they change
on any rebuild, so re-verify before re-applying):
  LOCATIONS=_o  db=Ie  auth=en  doc=Me  getDoc=na  setDoc=ft  colors=p  inkOnGold=tt
  Card=rt  Eyebrow=Ct  React=P  jsx-runtime=u  city/province picker=__DA_CITYPROV
  province map=__DA_GAME.PROVINCE_OF
"""
import sys

src, out, bundle_path = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(src, encoding="utf-8").read()
bundle = open(bundle_path, encoding="utf-8").read().strip()
if "__DA_LOC" in s:
    sys.exit("already patched")


def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        sys.exit(f"anchor found {n} times (expected {count}): {old[:90]}")
    s = s.replace(old, new)


# 1. module + component factories, next to the other patch modules
deps = (
    "var __DA_LOCDEPS=()=>({useState:P.useState,useEffect:P.useEffect,jsx:u.jsx,jsxs:u.jsxs,"
    "Fragment:u.Fragment,C:p,ink:tt,Card:rt,Eyebrow:Ct,CityProv:__DA_CITYPROV});"
    "var __DA_LOCHOME=__DA_LOC.makeHomeCard(__DA_LOCDEPS),__DA_LOCCREATE=__DA_LOC.makeCreateExtras(__DA_LOCDEPS),"
    "__DA_LOCLEAGUE=__DA_LOC.makeLeagueExtras(__DA_LOCDEPS),__DA_LOCSCORE=__DA_LOC.makeScoreExtras(__DA_LOCDEPS);"
)
rep("var __DA_PW=", bundle.rstrip(";") + ";" + deps + "var __DA_PW=")

# 2. start loading the list once the app boots (after LOCATIONS exists)
rep(
    '(0,n8.createRoot)(document.getElementById("root"))',
    'try{__DA_LOC.init({db:Ie,auth:en,doc:Me,getDoc:na,setDoc:ft,target:_o,provinceOf:__DA_GAME.PROVINCE_OF})}'
    'catch(__e){console.error("Locations init failed:",__e)}(0,n8.createRoot)(document.getElementById("root"))',
)

# 3. league create: save chosen fields, link any "not listed" request to the new league
rep(
    'homeBallpark:T||"",createdBy:t.uid,divisions:N,',
    'homeBallpark:T||"",homeFields:__DA_LOC.takeCreateFields(),createdBy:t.uid,divisions:N,',
)
rep(
    'await ft(Me(Ie,"leagues",j.id,"managers",t.uid)',
    '__DA_LOC.linkRef("leagues/"+j.id);await ft(Me(Ie,"leagues",j.id,"managers",t.uid)',
)

# 4. league create screen: field chips + "not listed" under the park picker
rep(
    'h&&Object.keys(_o[h]).map(Ae=>(0,u.jsx)("option",{value:Ae,children:Ae},Ae))]}),',
    'h&&Object.keys(_o[h]||{}).map(Ae=>(0,u.jsx)("option",{value:Ae,children:Ae},Ae))]}),'
    "(0,u.jsx)(__DA_LOCCREATE,{city:h,ballpark:B,setCity:m,setBallpark:C}),",
)

# 5. league Home field card: changing the park clears the chosen fields; add chips + "not listed"
rep(
    'async function sa(A,Y){await ft(Me(Ie,"leagues",t),{homeCity:A,homeBallpark:Y},{merge:!0}),n(ge=>({...ge,homeCity:A,homeBallpark:Y}))',
    'async function sa(A,Y){await ft(Me(Ie,"leagues",t),{homeCity:A,homeBallpark:Y,homeFields:[]},{merge:!0}),n(ge=>({...ge,homeCity:A,homeBallpark:Y,homeFields:[]}))',
)
rep(
    'r?.homeCity&&Object.keys(_o[r.homeCity]).map(A=>(0,u.jsx)("option",{value:A,children:A},A))]})',
    'r?.homeCity&&Object.keys(_o[r.homeCity]||{}).map(A=>(0,u.jsx)("option",{value:A,children:A},A))]}),'
    "(0,u.jsx)(__DA_LOCLEAGUE,{leagueId:t,league:r,onPlace:sa,onFields:A=>n(Y=>({...Y,homeFields:A}))})",
)

# 6. league scheduling: field choices = the league's chosen fields, else the park's
rep("(_o[r.homeCity]?.[r.homeBallpark]||[])", "__DA_LOC.fieldsFor(r.homeCity,r.homeBallpark,r?.homeFields)", 3)

# 7. scorecard: crash-safe lookups, then "use home field" + "not listed"
rep("ui&&Object.keys(_o[ui]).map(", "ui&&Object.keys(_o[ui]||{}).map(")
rep(
    'ui&&Gi&&_o[ui][Gi].map(D=>(0,u.jsxs)("option",{value:D,children:["Field ",D]},D))]})',
    'ui&&Gi&&(_o[ui]?.[Gi]||[]).map(D=>(0,u.jsxs)("option",{value:D,children:["Field ",D]},D))]}),'
    '(0,u.jsx)(__DA_LOCSCORE,{onPick:(c,b,f)=>{IB(c),xm(b),ed(f||"")}})',
)

# 8. team setup: Home field card right under Team info
rep("]}),f&&at,", ']}),f&&(0,u.jsx)(__DA_LOCHOME,{kind:"team",path:g?"teams/"+g:void 0}),f&&at,')

# 9. tournament dashboard: Venue card above Player level & ratings
rep(
    '(0,u.jsxs)(rt,{children:[(0,u.jsx)(Ct,{children:"Player level & ratings"})',
    '(0,u.jsx)(__DA_LOCHOME,{kind:"tournament",path:"tournaments/"+t}),'
    '(0,u.jsxs)(rt,{children:[(0,u.jsx)(Ct,{children:"Player level & ratings"})',
)

open(out, "w", encoding="utf-8").write(s)
print("patched OK", len(s))
