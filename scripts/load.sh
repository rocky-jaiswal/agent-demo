#!/usr/bin/env bash
# Sends a mix of support emails to the inbox.
#   COUNT=30 npm run load
set -euo pipefail

URL=${URL:-http://localhost:3001}
COUNT=${COUNT:-20}

SHIPPED=0f8fad5b-d9cb-469f-a165-70867728950e
PROCESSING=7c9e6679-7425-40de-944b-e07fc1f90ae7
DELIVERED=9b2d3f4e-1c2a-4b8d-9e7f-6a5b4c3d2e1f
UNKNOWN=11111111-2222-4333-8444-555555555555

email() { printf '{"from":"%s","subject":"%s","body":"%s"}' "$1" "$2" "$3"; }

for _ in $(seq 1 "$COUNT"); do
  case $((RANDOM % 8)) in
    0) body=$(email jane@example.com "Where is my order?" "Hi, my order $SHIPPED has not arrived yet. Where is it?") ;;
    1) body=$(email bob@example.com "Order status" "What is the status of order $PROCESSING please?") ;;
    2) body=$(email ana@example.com "Refund please" "The beans in order $DELIVERED were stale, I want a refund.") ;;
    3) body=$(email li@example.com "Refund" "I would like my money back for my order, it was terrible.") ;;    # no order id
    4) body=$(email sam@example.com "Tracking" "Can you check order $UNKNOWN, it should have arrived by now?") ;;
    5) body=$(email winner@spam.example "You WIN a prize" "Click here to claim your crypto prize now!!!") ;;
    6) body=$(email max@example.com "Disappointed" "I am really disappointed with the service lately.") ;;
    *) body=$(email kim@example.com "Question" "Do you also sell tea?") ;;
  esac

  curl -s -o /dev/null -w "%{http_code}  trace=%header{x-trace-id}\n" \
    -H 'content-type: application/json' -d "$body" "$URL/emails"
  sleep 0.3
done
