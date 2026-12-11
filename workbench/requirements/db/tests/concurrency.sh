#!/usr/bin/env bash
# End-to-end PostgreSQL transaction tests using independent client processes.
set -euo pipefail
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
psql -v ON_ERROR_STOP=1 -At <<'SQL' >/dev/null
BEGIN;
SET LOCAL workbench.tenant_id = 'tenant-concurrent';
SET LOCAL workbench.actor_id = 'business-concurrent';
SET LOCAL workbench.actor_role = 'BUSINESS';
SET LOCAL workbench.project_ids='["p1"]';
SELECT workbench.submit_demand('d-retry', 'Concurrent identical replay', 'p1', 'c-retry', 'k-retry');
SELECT workbench.submit_demand('d-race', 'Competing BP transitions', 'p1', 'c-race', 'k-race');
COMMIT;
SQL

# Two independent clients request the SAME operation. The first holds its
# transaction after writing. The second must wait and return the saved receipt.
same_request() {
  local hold="$1"
  psql -v ON_ERROR_STOP=1 -At <<SQL
BEGIN;
SET LOCAL workbench.tenant_id = 'tenant-concurrent';
SET LOCAL workbench.actor_id = 'bp-concurrent';
SET LOCAL workbench.actor_role = 'DATA_BP';
SET LOCAL workbench.project_ids='["p1"]';
SELECT workbench.advance_demand('d-retry', 'ANALYZING', 1, 'same-advance', 'same-key');
SELECT pg_sleep($hold);
COMMIT;
SQL
}
same_request 2 >"$tmpdir/retry-a.out" 2>"$tmpdir/retry-a.err" &
pid1=$!
sleep 0.3
same_request 0 >"$tmpdir/retry-b.out" 2>"$tmpdir/retry-b.err" &
pid2=$!
wait "$pid1"
wait "$pid2"
grep -E '^\{' "$tmpdir/retry-a.out" >"$tmpdir/retry-a.json"
grep -E '^\{' "$tmpdir/retry-b.out" >"$tmpdir/retry-b.json"
cmp "$tmpdir/retry-a.json" "$tmpdir/retry-b.json"

# Two different valid transitions compete against the SAME expected revision.
# Exactly one must win and the other must return REVISION_CONFLICT.
competing_request() {
  local next="$1" key="$2" hold="$3"
  psql -v ON_ERROR_STOP=1 -At <<SQL
BEGIN;
SET LOCAL workbench.tenant_id = 'tenant-concurrent';
SET LOCAL workbench.actor_id = 'bp-concurrent';
SET LOCAL workbench.actor_role = 'DATA_BP';
SET LOCAL workbench.project_ids='["p1"]';
SELECT workbench.advance_demand('d-race', '$next', 1, '$key', '$key');
SELECT pg_sleep($hold);
COMMIT;
SQL
}
competing_request ANALYZING 'race-a' 2 >"$tmpdir/race-a.out" 2>"$tmpdir/race-a.err" &
pid1=$!
sleep 0.3
competing_request CANCELLED 'race-b' 0 >"$tmpdir/race-b.out" 2>"$tmpdir/race-b.err" &
pid2=$!
set +e
wait "$pid1"; rc1=$?
wait "$pid2"; rc2=$?
set -e
if [[ "$rc1" -ne 0 || "$rc2" -eq 0 ]]; then
  echo "Expected first commit success and second stale revision failure: $rc1 / $rc2" >&2
  cat "$tmpdir"/race-*.err >&2
  exit 1
fi
grep -q 'REVISION_CONFLICT' "$tmpdir/race-b.err"

psql -v ON_ERROR_STOP=1 -At <<'SQL' >"$tmpdir/assert.out"
SET workbench.tenant_id = 'tenant-concurrent';
DO $verify$
BEGIN
  IF (SELECT count(*) FROM workbench.demand
      WHERE tenant_id='tenant-concurrent' AND demand_id='d-retry' AND revision=2) <> 1 THEN
    RAISE EXCEPTION 'SAME_KEY_RETRY_CHANGED_REVISION';
  END IF;
  IF (SELECT count(*) FROM workbench.outbox_event
      WHERE tenant_id='tenant-concurrent' AND demand_id='d-retry') <> 2 THEN
    RAISE EXCEPTION 'SAME_KEY_RETRY_DUPLICATED_EVENT';
  END IF;
  IF (SELECT count(*) FROM workbench.command_receipt
      WHERE tenant_id='tenant-concurrent' AND idempotency_key='same-key') <> 1 THEN
    RAISE EXCEPTION 'SAME_KEY_RETRY_DUPLICATED_RECEIPT';
  END IF;
  IF (SELECT count(*) FROM workbench.demand
      WHERE tenant_id='tenant-concurrent' AND demand_id='d-race'
      AND revision=2 AND status='ANALYZING') <> 1 THEN
    RAISE EXCEPTION 'STALE_WRITER_OVERWROTE_WINNER';
  END IF;
  IF (SELECT count(*) FROM workbench.outbox_event
      WHERE tenant_id='tenant-concurrent' AND demand_id='d-race') <> 2 THEN
    RAISE EXCEPTION 'RACE_INSERTED_DUPLICATE_EVENT';
  END IF;
END $verify$;
SELECT 'P1_CONCURRENT_TRANSACTIONS_PASS';
SQL
grep -q 'P1_CONCURRENT_TRANSACTIONS_PASS' "$tmpdir/assert.out"
echo 'P1_CONCURRENT_TRANSACTIONS_PASS'
