#!/usr/bin/env bash
# Plays the human in the loop: reviews every ticket waiting for approval.
# Approves ~75% of the drafts, rejects the rest with feedback.
#   npm run review
set -euo pipefail

URL=${URL:-http://localhost:3001}

ids=$(curl -s "$URL/tickets?state=AWAITING_APPROVAL" | node -e '
  const tickets = JSON.parse(require("fs").readFileSync(0, "utf8"))
  console.log(tickets.map((t) => t.id).join("\n"))')

for id in $ids; do
  if (( RANDOM % 4 == 0 )); then
    decision='{"approved":false,"feedback":"Too formal - please make it friendlier and mention our 10% voucher.","reviewer":"alex"}'
  else
    decision='{"approved":true,"reviewer":"alex"}'
  fi
  curl -s -o /dev/null -w "%{http_code}  $id  trace=%header{x-trace-id}\n" \
    -H 'content-type: application/json' -d "$decision" "$URL/tickets/$id/review"
done
