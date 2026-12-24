#!/usr/bin/env bash
# usage: source scripts/dev-shop.sh   -> registers a fresh shop, sets API, TOKEN, H
export API=${API:-http://localhost:8080}
PHONE="9$(date +%s | tail -c 10)"
export TOKEN=$(curl -s -X POST "$API/api/v1/auth/register" -H 'Content-Type: application/json' \
  -d "{\"fullName\":\"Dev Owner\",\"phone\":\"$PHONE\",\"password\":\"dev-pass-123\",\"shopName\":\"Dev Shop\",\"stateCode\":\"27\"}" | jq -r .token)
export H="Authorization: Bearer $TOKEN"
