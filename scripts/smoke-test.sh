#!/usr/bin/env bash
# End-to-end check of auth, roles, tracking and safeguards against a running server.
# Usage: start the server with a fresh DATA_DIR and ADMIN_EMAIL=boss@x.com ADMIN_PASSWORD=Sup3rSecret99 SEED_DEMO=1, then:
#   scripts/smoke-test.sh http://localhost:3100
B=${1:-http://localhost:3000}; J='-H Content-Type:application/json'; T=$(mktemp -d)
curl -s -c $T/admin $J -d '{"email":"boss@x.com","password":"Sup3rSecret99"}' $B/api/auth/login -o /dev/null
curl -s -b $T/admin $J -d '{"name":"Mia PM","email":"mia@x.com","role":"manager","password":"Manager12345"}' $B/api/users -o /dev/null
curl -s -c $T/mia $J -d '{"email":"mia@x.com","password":"Manager12345"}' $B/api/auth/login -o /dev/null
curl -s -b $T/mia -c $T/mia $J -d '{"current":"Manager12345","next":"MiaOwnPass2026"}' $B/api/auth/password -o /dev/null
code() { curl -s -o /dev/null -w "%{http_code}" "$@"; }
echo "manager create project   (200): $(code -b $T/mia $J -d '{"id":"SH-200","name":"Test PM","client":"ACME","target":50,"surveyUrl":"https://survey.example.com/x","invited":5}' $B/api/projects)"
echo "manager delete project   (403): $(code -X DELETE -b $T/mia $B/api/projects/SH-200)"
echo "manager list users       (403): $(code -b $T/mia $B/api/users)"
echo "manager links csv rows   (6)  : $(curl -s -b $T/mia $B/api/projects/SH-200/links | wc -l | tr -d ' ')  (header + 5, no trailing newline => 5)"
echo "entry link redirect      (302): $(curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}' "$B/s/SH-200?rid=ABC123")"
echo "end redirect complete    (200): $(code "$B/r?pid=SH-200&status=complete&rid=ABC123")"
echo "duplicate finish         : $(curl -s "$B/api/hit?pid=SH-200&status=complete&rid=ABC123" | head -c 80)"
# ── Panel company redirects: URLs saved once per panel, reused by the project, respondent returned to the panel ──
PJ=$(curl -s -b $T/mia $J -d '{"name":"Acme Panel","completeUrl":"https://panel.example.com/c?pid=[PID]","terminateUrl":"https://panel.example.com/t","overquotaUrl":"https://panel.example.com/q"}' $B/api/panels)
PID_=$(echo "$PJ" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "panel create (id)            : $PID_"
echo "panel duplicate name   (400) : $(code -b $T/mia $J -d '{"name":"Acme Panel","completeUrl":"https://x.com/c","terminateUrl":"https://x.com/t","overquotaUrl":"https://x.com/q"}' $B/api/panels)"
echo "panel without Complete (400) : $(code -b $T/mia $J -d '{"name":"Bad","terminateUrl":"https://x.com/t","overquotaUrl":"https://x.com/q"}' $B/api/panels)"
echo "panel javascript: URL  (400) : $(code -b $T/mia $J -d '{"name":"Evil","completeUrl":"javascript:alert(1)","terminateUrl":"https://x.com/t","overquotaUrl":"https://x.com/q"}' $B/api/panels)"
curl -s -b $T/mia $J -d "{\"id\":\"SH-201\",\"name\":\"Panel PM\",\"client\":\"ACME\",\"target\":50,\"surveyUrl\":\"https://survey.example.com/y\",\"panelId\":\"$PID_\"}" $B/api/projects -o /dev/null
curl -s -o /dev/null "$B/s/SH-201?panel=acme-panel&rid=P1"; curl -s -o /dev/null "$B/s/SH-201?rid=P2"; sleep 2
echo "complete -> panel (302 .../c?pid=P1)  : $(curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}' "$B/r?pid=SH-201&status=complete&rid=P1")"
echo "terminate -> panel (302 .../t?pid=P2) : $(curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}' "$B/r?pid=SH-201&status=terminate&rid=P2")"
sleep 2
echo "conflicting repeat keeps first outcome (.../c?pid=P1): $(curl -s -o /dev/null -w '%{redirect_url}' "$B/r?pid=SH-201&status=terminate&rid=P1")"
echo "quota full -> panel (.../q?pid=P3)    : $(curl -s -o /dev/null -w '%{redirect_url}' "$B/r?pid=SH-201&status=overquota&rid=P3")"
echo "security falls back to terminate (.../t?pid=P4): $(curl -s -o /dev/null -w '%{redirect_url}' "$B/r?pid=SH-201&status=security&rid=P4")"
echo "project with no panel -> thank-you page (200): $(code "$B/r?pid=SH-200&status=terminate&rid=NOPANEL1")"
echo "panel list blocked for anonymous (401): $(code $B/api/panels)"
echo "panel delete while in use (400): $(curl -s -b $T/admin -X DELETE $B/api/panels/$PID_ | head -c 120)"
# ── New survey flow: create (redirect URLs ready) -> company link saved (goes live by itself) -> respondent -> automatic status ──
NS=$(curl -s -b $T/mia $J -d '{"name":"Flow check","client":"ACME Co","target":10,"bidLoi":8}' $B/api/surveys | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "new survey (id)                  : $NS"
echo "draft entry link not open  (503) : $(code "$B/s/$NS?rid=D1")"
echo "draft outcome not recorded       : $(curl -s -b $T/mia "$B/api/hit?pid=$NS&status=complete&rid=D1" | head -c 70)"
echo "company link saved, id param auto: $(curl -s -b $T/mia -X PATCH $J -d '{"surveyUrl":"https://survey.example.com/s/abc?pid=[ID]"}' $B/api/surveys/$NS | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['ok'],'param =',d['ridParam'])")"
echo "javascript: link refused   (400) : $(code -b $T/mia -X PATCH $J -d '{"surveyUrl":"javascript:alert(1)"}' $B/api/surveys/$NS)"
echo "main link forwards   (302 ...pid=): $(curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}' "$B/s/$NS?rid=F1")"; sleep 2
echo "outcome recorded            (200): $(code "$B/r?pid=$NS&status=complete&rid=F1")"; sleep 2
echo "live counts after outcome (C=1)  : $(curl -s -b $T/mia $B/api/state | python3 -c "import sys,json;d=json.load(sys.stdin);print([p['completes'] for p in d['projects'] if p['id']=='$NS'][0])")"
curl -s -A "Mozilla ProofPoint" -o /dev/null "$B/s/SH-200?rid=SCAN1"
echo "respondent export:"; curl -s -b $T/mia $B/api/projects/SH-200/export | head -4 | sed 's/^/   /'
curl -s -b $T/mia $J -d '{"pid":"SH-200","count":10}' $B/api/simulate -o /dev/null; sleep 30
cnt='import sys,json;d=json.load(sys.stdin);d=d.get("snapshot",d);p=[x for x in d["projects"] if x["id"]=="SH-200"][0];print(p["completes"],p["terminates"],p["overquota"],p["securityTerminates"])'
echo "counts after simulation (C/T/OQ/SEC): $(curl -s -b $T/mia $B/api/state | python3 -c "$cnt")"
echo "purge test data          : $(curl -s -b $T/admin $J -d '{"action":"purge-test"}' $B/api/admin | python3 -c "import sys,json;d=json.load(sys.stdin);print('removed',d['removed'])")"
echo "counts after purge (back to 1/0/0/0): $(curl -s -b $T/mia $B/api/state | python3 -c "$cnt")"
echo "foreign Origin POST      (403): $(code -b $T/mia -H 'Origin: http://evil.com' $J -d '{}' $B/api/simulate)"
AID=$(curl -s -b $T/admin $B/api/auth/me | python3 -c "import sys,json;print(json.load(sys.stdin)['user']['id'])")
echo "demote only admin        : $(curl -s -b $T/admin -X PATCH $J -d '{"role":"manager"}' $B/api/users/$AID)"
echo "delete own account       : $(curl -s -b $T/admin -X DELETE $B/api/users/$AID)"
MID=$(curl -s -b $T/admin $B/api/users | python3 -c "import sys,json;print([u['id'] for u in json.load(sys.stdin)['users'] if u['email']=='mia@x.com'][0])")
echo "manager session before role change (200): $(code -b $T/mia $B/api/state)"
curl -s -b $T/admin -X PATCH $J -d '{"role":"client","projectIds":["SH-101"]}' -o /dev/null $B/api/users/$MID
echo "same session after role change     (401): $(code -b $T/mia $B/api/state)"
echo "lockout after 5 bad passwords:"; for i in 1 2 3 4 5 6; do curl -s $J -d '{"email":"mia@x.com","password":"wrongwrong1"}' $B/api/auth/login | head -c 100 | sed 's/^/   /'; echo; done
echo "page access: login anon=$(code $B/login) | / anon=$(curl -s -o /dev/null -w '%{http_code}->%{redirect_url}' $B/) | /admin anon=$(curl -s -o /dev/null -w '%{http_code}->%{redirect_url}' $B/admin) | /admin admin=$(code -b $T/admin $B/admin)"
echo "audit trail (latest 6):"; curl -s -b $T/admin "$B/api/audit?limit=6" | python3 -c "import sys,json;[print('   ',e['actor'],e['action'],'|',e['detail']) for e in json.load(sys.stdin)['entries']]"
