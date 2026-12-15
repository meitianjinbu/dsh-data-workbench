\set ON_ERROR_STOP on
SET search_path TO workbench, public;

-- Demand starts with no requirement for technical fields, as in T01.
INSERT INTO demand(tenant_id, demand_id, revision, status, requester_id, title)
VALUES ('tenant-a', 'd-1', 1, 'DRAFT', 'business-1', 'Need abnormal temperature alerts');
DO $$ BEGIN
  IF (SELECT count(*) FROM demand WHERE tenant_id='tenant-a' AND demand_id='d-1'
    AND project_id IS NULL AND bp_id IS NULL) <> 1 THEN
    RAISE EXCEPTION 'T01 initial Demand missing';
  END IF;
END $$;

-- Tenant-qualified foreign keys must reject other tenant's Demand reference.
DO $$ BEGIN
  BEGIN
    INSERT INTO issue(tenant_id, issue_id, demand_id, revision, type, description, owner_role, status)
    VALUES ('tenant-b', 'issue-wrong', 'd-1', 1, 'SEMANTIC', 'wrong tenant', 'DATA_BP', 'OPEN');
    RAISE EXCEPTION 'ISSUE_CROSS_TENANT_ALLOWED';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END $$;
INSERT INTO demand(tenant_id, demand_id, revision, status, requester_id, title)
VALUES ('tenant-b', 'd-1', 1, 'DRAFT', 'business-b', 'Independent second-tenant demand');
INSERT INTO issue(tenant_id, issue_id, demand_id, revision, type, description, owner_role, status)
VALUES ('tenant-b', 'issue-ok', 'd-1', 1, 'SEMANTIC', 'valid scope', 'DATA_BP', 'OPEN');

-- A formal artifact revision is immutable after insertion.
INSERT INTO artifact_revision(tenant_id, demand_id, kind, artifact_id, revision, content)
VALUES ('tenant-a','d-1','BusinessIntent','intent-1',1,'{"title":"original"}'::jsonb);
DO $$ BEGIN
  BEGIN
    UPDATE artifact_revision SET content='{"title":"changed"}'::jsonb
    WHERE tenant_id='tenant-a' AND artifact_id='intent-1';
    RAISE EXCEPTION 'ARTIFACT_MUTABLE';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    DELETE FROM artifact_revision WHERE tenant_id='tenant-a' AND artifact_id='intent-1';
    RAISE EXCEPTION 'ARTIFACT_DELETE_ALLOWED';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- Receipts are scoped by tenant and cannot be duplicated for the same tenant.
INSERT INTO command_receipt(tenant_id, idempotency_key, command_id, request_hash, actor_id, response)
VALUES ('tenant-a','submit-key','cmd-1','hash-1','business-1','{"ok":true}'::jsonb),
       ('tenant-b','submit-key','cmd-2','hash-2','business-b','{"ok":true}'::jsonb);
DO $$ BEGIN
  BEGIN
    INSERT INTO command_receipt(tenant_id, idempotency_key, command_id, request_hash, actor_id, response)
    VALUES ('tenant-a','submit-key','cmd-3','hash-3','business-1','{"ok":true}'::jsonb);
    RAISE EXCEPTION 'DUPLICATE_RECEIPT_ALLOWED';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;

-- Optimistic version predicate must update once and reject stale replays.
DO $$ DECLARE n integer;
BEGIN
  UPDATE demand SET revision=revision+1, status='ANALYZING', bp_id='bp-1'
  WHERE tenant_id='tenant-a' AND demand_id='d-1' AND revision=1;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FIRST_REVISION_UPDATE_FAILED'; END IF;
  UPDATE demand SET revision=revision+1, status='READY_FOR_REVIEW'
  WHERE tenant_id='tenant-a' AND demand_id='d-1' AND revision=1;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'STALE_REVISION_WRITE'; END IF;
END $$;

-- A transaction rolls back its Demand and Outbox together.
BEGIN;
INSERT INTO demand(tenant_id, demand_id, revision, status, requester_id, title)
VALUES ('tenant-a','rolled-back',1,'DRAFT','business-1','should disappear');
INSERT INTO outbox_event(event_id, tenant_id, demand_id, aggregate_revision, event_type, causation_id, payload)
VALUES ('00000000-0000-0000-0000-000000000001','tenant-a','rolled-back',1,'demand.created','cmd-rollback','{}'::jsonb);
ROLLBACK;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM demand WHERE tenant_id='tenant-a' AND demand_id='rolled-back')
    OR EXISTS(SELECT 1 FROM outbox_event WHERE event_id='00000000-0000-0000-0000-000000000001')
  THEN RAISE EXCEPTION 'TRANSACTION_OUTBOX_NOT_ATOMIC'; END IF;
END $$;

-- A committed outbox event is immutable except delivery bookkeeping.
INSERT INTO outbox_event(event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
VALUES('00000000-0000-0000-0000-000000000002','tenant-a','d-1',2,
 'demand.status_changed','cmd-start','{"next":"ANALYZING"}'::jsonb);
DO $$ BEGIN
  BEGIN
    UPDATE outbox_event SET payload='{"next":"CLOSED"}'::jsonb
    WHERE event_id='00000000-0000-0000-0000-000000000002';
    RAISE EXCEPTION 'OUTBOX_PAYLOAD_MUTABLE';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
UPDATE outbox_event SET delivery_attempts=1
WHERE event_id='00000000-0000-0000-0000-000000000002';
DO $$ BEGIN
  IF (SELECT delivery_attempts FROM outbox_event
      WHERE event_id='00000000-0000-0000-0000-000000000002') <> 1 THEN
    RAISE EXCEPTION 'OUTBOX_DELIVERY_BOOKKEEPING_FAILED';
  END IF;
END $$;


-- Row-level isolation is checked using a non-owner role (postgres superuser bypasses RLS).
CREATE ROLE workbench_ci_reader NOLOGIN NOSUPERUSER;
GRANT USAGE ON SCHEMA workbench TO workbench_ci_reader;
GRANT SELECT ON workbench.demand TO workbench_ci_reader;
SET ROLE workbench_ci_reader;
SET workbench.tenant_id = 'tenant-a';
DO $$ BEGIN
  IF (SELECT count(*) FROM workbench.demand WHERE demand_id='d-1') <> 1 THEN
    RAISE EXCEPTION 'TENANT_A_READ_SCOPE_FAILED';
  END IF;
  IF EXISTS(SELECT 1 FROM workbench.demand WHERE requester_id='business-b') THEN
    RAISE EXCEPTION 'TENANT_B_ROW_LEAKED_TO_A';
  END IF;
END $$;
SET workbench.tenant_id = 'tenant-b';
DO $$ BEGIN
  IF (SELECT count(*) FROM workbench.demand WHERE demand_id='d-1') <> 1 THEN
    RAISE EXCEPTION 'TENANT_B_READ_SCOPE_FAILED';
  END IF;
  IF EXISTS(SELECT 1 FROM workbench.demand WHERE requester_id='business-1') THEN
    RAISE EXCEPTION 'TENANT_A_ROW_LEAKED_TO_B';
  END IF;
END $$;
RESET workbench.tenant_id;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM workbench.demand) THEN
    RAISE EXCEPTION 'TENANT_UNBOUND_READ_WAS_ALLOWED';
  END IF;
END $$;
RESET ROLE;

SELECT 'P1_POSTGRES_CONSTRAINTS_PASS' AS result;
