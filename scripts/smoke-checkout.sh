#!/usr/bin/env bash
set -euo pipefail
API=${API:-http://localhost:8080}; N=${N:-50}
TOKEN=$(curl -sf -X POST "$API/api/v1/auth/demo-login" -H 'Content-Type: application/json' -d '{"shopType":"GROCERY"}' | jq -r .token)
A="Authorization: Bearer $TOKEN"; J='Content-Type: application/json'
PID=$(curl -sf "$API/api/v1/products/barcode/2001000000081" -H "$A" | jq -r .id)
ITEMS="[{\"productId\":\"$PID\",\"quantity\":1,\"lineDiscountAmount\":0,\"serialNumbers\":[]}]"
TOTAL=$(curl -sf -X POST "$API/api/v1/invoices/preview" -H "$A" -H "$J" -d "{\"items\":$ITEMS,\"billDiscount\":null,\"customerId\":null}" | jq .grandTotal)
for i in $(seq 1 "$N"); do
  KEY=$(uuidgen 2>/dev/null || cat /proc/sys/kernel/random/uuid)
  curl -s -o /dev/null -w '%{http_code} %{time_total}\n' -X POST "$API/api/v1/invoices" -H "$A" -H "$J" \
    -d "{\"idempotencyKey\":\"$KEY\",\"expectedGrandTotal\":$TOTAL,\"customerId\":null,\"items\":$ITEMS,\"billDiscount\":null,\"paymentDetails\":{\"splits\":[{\"mode\":\"CASH\",\"amount\":$TOTAL,\"reference\":null}],\"cashTendered\":null,\"changeReturned\":null}}"
done
