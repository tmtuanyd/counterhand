#!/bin/sh
# Loads Counterhand's workflows and tokens into n8n, then starts it. Needs `n8n` on the path.
set -eu
umask 077
TOKENS=$(mktemp)
export TOKENS
node -e '
  const token = (id, name, value) => ({ id, name, type: "httpHeaderAuth", data: { name: "Authorization", value: `Bearer ${value}` } });
  const { N8N_WEBHOOK_TOKEN, AUTOMATION_TOKEN } = process.env;
  if (!N8N_WEBHOOK_TOKEN || !AUTOMATION_TOKEN) throw new Error("Set N8N_WEBHOOK_TOKEN and AUTOMATION_TOKEN.");
  require("fs").writeFileSync(process.env.TOKENS, JSON.stringify([
    token("counterhandNewsT", "Counterhand news token", N8N_WEBHOOK_TOKEN),
    token("counterhandApiTk", "Counterhand API token", AUTOMATION_TOKEN),
  ]));
'
n8n import:credentials --input="$TOKENS"
rm "$TOKENS"
n8n import:workflow --separate --input="${WORKFLOWS_DIR:-/workflows}"
# An import always arrives switched off. Publishing before the start switches it on.
for id in counterhandNews1 counterhandDue01 counterhandDaily; do
  n8n publish:workflow --id="$id"
done
exec n8n start
