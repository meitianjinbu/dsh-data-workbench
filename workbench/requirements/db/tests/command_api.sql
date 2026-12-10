\set ON_ERROR_STOP on
SET search_path TO workbench, public;

-- The identity context here is a TEST FIXTURE, not an authenticated gateway.
SET workbench.tenant_id = 'tenant-a';
SET workbench.actor_id = 'requester-a';
SET workbench.actor_role = 'BUSINESS';
SET workbench.project_ids='["p1"]';

DO $test$
DECLARE first jsonb; replay jsonb; invalid boolean := false;
BEGIN
  first := workbench.submit_demand('d-command', 'Predict equipment fault', 'p1', 'submit-1', 'key-a');
  IF first->'demand'->>'status' <> 'DRAFT' OR (first->'demand'->>'revision')::int <> 1
     OR first->'demand'->>'requester_id' <> 'requester-a' THEN
    RAISE EXCEPTION 'CREATION_FAILED';
  END IF;
  replay := workbench.submit_demand('d-command', 'Predict equipment fault', 'p1', 'submit-1', 'key-a');
  IF replay IS DISTINCT FROM first THEN RAISE EXCEPTION 'REPLAY_CHANGED'; END IF;
  IF (SELECT count(*) FROM workbench.outbox_event WHERE demand_id = 'd-command') <> 1 THEN
    RAISE EXCEPTION 'DUPLICATE_OUTBOX';
  END IF;
  BEGIN
    PERFORM workbench.submit_demand('d-command', 'Changed content', 'p1', 'submit-1', 'key-a');
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF;
    invalid := true;
  END;
  IF NOT invalid THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT_NOT_REJECTED'; END IF;
END $test$;

-- Same identifier in a different tenant must create a separate aggregate and receipt.
SET workbench.tenant_id = 'tenant-b';
SET workbench.actor_id = 'requester-b';
DO $test$
DECLARE r jsonb;
BEGIN
  r := workbench.submit_demand('d-command', 'Different organization', 'p1', 'submit-1', 'key-a');
  IF r->'demand'->>'tenant_id' <> 'tenant-b' THEN RAISE EXCEPTION 'TENANT_ISOLATION_FAILED'; END IF;
END $test$;

SET workbench.tenant_id = 'tenant-a';
SET workbench.actor_id = 'bp-a';
SET workbench.actor_role = 'DATA_BP';
DO $test$
DECLARE a jsonb; replay jsonb; denied boolean := false;
BEGIN
  a := workbench.advance_demand('d-command', 'ANALYZING', 1, 'advance-1', 'key-advance');
  replay := workbench.advance_demand('d-command', 'ANALYZING', 1, 'advance-1', 'key-advance');
  IF a IS DISTINCT FROM replay OR (a->'demand'->>'revision')::int <> 2 THEN
    RAISE EXCEPTION 'ADVANCE_REPLAY_FAILED';
  END IF;
  BEGIN
    PERFORM workbench.advance_demand('d-command', 'READY_FOR_REVIEW', 1, 'advance-2', 'key-stale');
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'REVISION_CONFLICT' THEN RAISE; END IF;
    denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'STALE_REVISION_ACCEPTED'; END IF;
  denied := false;
  BEGIN
    PERFORM workbench.advance_demand('d-command', 'BASELINED', 2, 'baseline', 'key-base');
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'FORMAL_GATE_UNAVAILABLE' THEN RAISE; END IF;
    denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'BASELINE_ALLOWED'; END IF;
  IF (SELECT count(*) FROM workbench.outbox_event WHERE tenant_id='tenant-a' AND demand_id='d-command') <> 2
  THEN RAISE EXCEPTION 'OUTBOX_COUNT_WRONG'; END IF;
END $test$;

-- BP takeover must be refused; unauthorized actors must not advance.
SET workbench.actor_id = 'bp-other';
DO $test$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM workbench.advance_demand('d-command', 'READY_FOR_REVIEW', 2, 'hijack', 'hijack-key');
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
    denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'BP_HIJACK_ALLOWED'; END IF;
END $test$;

SET workbench.actor_id = 'requester-a';
SET workbench.actor_role = 'BUSINESS';
SET workbench.project_ids='["p1"]';
DO $test$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM workbench.advance_demand('d-command', 'READY_FOR_REVIEW', 2, 'bad-role', 'role-key');
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
    denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'ROLE_NOT_ENFORCED'; END IF;
END $test$;

-- Transaction rollback: the aggregate, receipt and outbox must all roll back.
BEGIN;
SELECT workbench.submit_demand('rollback-demand', 'Must not persist', 'p1', 'rollback-1', 'key-rollback');
ROLLBACK;
DO $test$
BEGIN
  IF EXISTS (SELECT 1 FROM workbench.demand WHERE demand_id='rollback-demand')
    OR EXISTS (SELECT 1 FROM workbench.command_receipt WHERE idempotency_key='key-rollback')
    OR EXISTS (SELECT 1 FROM workbench.outbox_event WHERE demand_id='rollback-demand')
  THEN RAISE EXCEPTION 'TRANSACTION_ROLLBACK_INCOMPLETE'; END IF;
END $test$;

-- Response remains repeatable in a fresh database session, not in process memory.
\connect workbench_test postgres 127.0.0.1 5432
SET workbench.tenant_id = 'tenant-a';
SET workbench.actor_id = 'requester-a';
SET workbench.actor_role = 'BUSINESS';
SET workbench.project_ids='["p1"]';
DO $test$
DECLARE old jsonb;
BEGIN
  old := workbench.submit_demand('d-command', 'Predict equipment fault', 'p1', 'submit-1', 'key-a');
  IF (old->'demand'->>'revision')::int <> 1 THEN RAISE EXCEPTION 'RESTART_REPLAY_FAILED'; END IF;
  IF (SELECT count(*) FROM workbench.outbox_event WHERE tenant_id='tenant-a' AND demand_id='d-command') <> 2
  THEN RAISE EXCEPTION 'RESTART_ADDED_EVENT'; END IF;
END $test$;


-- Complete first-message intake is an immutable artifact in the same command transaction.
SET workbench.tenant_id = 'tenant-a';
SET workbench.actor_id = 'requester-a';
SET workbench.actor_role = 'BUSINESS';
SET workbench.project_ids='["p1"]';
DO $rich$
DECLARE
  payload jsonb := jsonb_build_object(
    'message','完整诉求：续约率按月查看，销售与财务口径需确认；历史合同重签；要看 BI 趋势并支持 Agent 消费',
    'sourceRefs',jsonb_build_array(jsonb_build_object('id','chat1','version','1','locator','chat/5#message')),
    'attachments',jsonb_build_array(jsonb_build_object('id','image1','kind','IMAGE','version','2','locator','screenshot#2'))
  );
  a jsonb;
  b jsonb;
  conflict boolean := false;
BEGIN
  a := workbench.submit_demand('d-rich','续约率分析需求', 'p1', 'cmd-rich','key-rich',payload);
  b := workbench.submit_demand('d-rich','续约率分析需求', 'p1', 'cmd-rich','key-rich',payload);
  IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'RICH_REPLAY_CHANGED'; END IF;
  IF (SELECT count(*) FROM workbench.artifact_revision
    WHERE tenant_id='tenant-a' AND demand_id='d-rich' AND kind='InitialIntake') <> 1 THEN
    RAISE EXCEPTION 'RICH_INTAKE_NOT_PERSISTED';
  END IF;
  IF (SELECT content #>> '{attachments,0,locator}' FROM workbench.artifact_revision
    WHERE tenant_id='tenant-a' AND demand_id='d-rich' AND kind='InitialIntake') <> 'screenshot#2' THEN
    RAISE EXCEPTION 'RICH_ATTACHMENT_LOST';
  END IF;
  BEGIN
    PERFORM workbench.submit_demand('d-rich','续约率分析需求', 'p1', 'cmd-rich','key-rich',
      jsonb_set(payload,'{message}','"changed"'::jsonb));
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF;
    conflict := true;
  END;
  IF NOT conflict THEN RAISE EXCEPTION 'RICH_PAYLOAD_CONFLICT_NOT_DETECTED'; END IF;
END $rich$;

SELECT 'P1_TRANSACTION_COMMAND_API_PASS' AS result;

-- R1: actual PostgreSQL negative controls, not mocked authorization.
SET workbench.tenant_id='tenant-project';
SET workbench.actor_id='business-project';
SET workbench.actor_role='BUSINESS';
SET workbench.project_ids='["p1"]';
DO $project$
DECLARE failures text[]:=ARRAY[]::text[];
BEGIN
 PERFORM workbench.submit_demand('project-demand','Project scoped demand','p1','project-create','project-create');
 PERFORM set_config('workbench.project_ids','[]',false);
 BEGIN
  PERFORM workbench.submit_demand('project-demand','Project scoped demand','p1','project-create','project-create');
  failures:=array_append(failures,'REVOKED_REPLAY_ALLOWED');
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FORBIDDEN' THEN RAISE; END IF; END;
 BEGIN
  PERFORM workbench.submit_demand('outside-demand','Outside project','p2','outside-create','outside-create');
  failures:=array_append(failures,'CROSS_PROJECT_SUBMIT_ALLOWED');
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FORBIDDEN' THEN RAISE; END IF; END;
 PERFORM set_config('workbench.project_ids','["p1"]',false);
 BEGIN
  PERFORM workbench.submit_demand('no-project','Missing project',NULL,'no-project','no-project');
  failures:=array_append(failures,'MISSING_PROJECT_ALLOWED');
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FORBIDDEN' THEN RAISE; END IF; END;
 PERFORM set_config('workbench.actor_id','bp-project',false);
 PERFORM set_config('workbench.actor_role','DATA_BP',false);
 PERFORM set_config('workbench.project_ids','["p2"]',false);
 BEGIN
  PERFORM workbench.advance_demand('project-demand','ANALYZING',1,'project-advance','project-advance');
  failures:=array_append(failures,'CROSS_PROJECT_CLAIM_ALLOWED');
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FORBIDDEN' THEN RAISE; END IF; END;
 PERFORM set_config('workbench.project_ids','["p1"]',false);
 PERFORM workbench.advance_demand('project-demand','ANALYZING',1,'project-advance','project-advance');
 PERFORM set_config('workbench.project_ids','[]',false);
 BEGIN
  PERFORM workbench.advance_demand('project-demand','ANALYZING',1,'project-advance','project-advance');
  failures:=array_append(failures,'REVOKED_BP_REPLAY_ALLOWED');
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FORBIDDEN' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM workbench.outbox_event WHERE tenant_id='tenant-project')<>2 THEN
  failures:=array_append(failures,'UNAUTHORIZED_OUTBOX_MUTATION');
 END IF;
 IF cardinality(failures)>0 THEN RAISE EXCEPTION 'PROJECT_AUTHORIZATION_FAILURES: %',failures; END IF;
END $project$;
