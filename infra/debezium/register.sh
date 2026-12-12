#!/bin/sh
# Registers (idempotently) the Postgres CDC connector with Debezium Connect.
set -e
echo "Registering Debezium connector clinic-tokens-cdc..."
until curl -sf http://debezium:8083/connectors >/dev/null; do sleep 3; done
curl -sf -X PUT -H "Content-Type: application/json" \
  --data @/tokens-connector.json \
  http://debezium:8083/connectors/clinic-tokens-cdc/config
echo
echo "Connector registered."
