\set ON_ERROR_STOP on
-- RED spec-driven test: V1.1 D11 CollaborationRequest, durable across connections.
SET search_path TO workbench,public;
SET workbench.tenant_id='collab-t1';
SET workbench.actor_id='requester-1';
SET workbench.actor_role='BUSINESS';
SET workbench.project_ids='["p1"]';
SELECT workbench.submit_demand('d1','Need recurring renewal KPI with BI and agents', 'p1', 'create-1','create-key',
  '{"message":"按月续约率，销售和财务口径存在冲突；重签合同需要去重，BI和Agent都要用","attachments":[],"sourceRefs":[]}'::jsonb);
SET workbench.actor_id='bp-1';
SET workbench.actor_role='DATA_BP';
SET workbench.project_ids='["p1"]';
SELECT workbench.advance_demand('d1','ANALYZING',1,'start-1','start-key');

-- Analysis Issues must already exist in the tenant-specific professional review context.
INSERT INTO workbench.issue(tenant_id, issue_id, demand_id, revision, type, description, owner_role, status)
VALUES ('collab-t1','issue-semantic-1','d1',1,'SEMANTIC','续约率计算主体','BUSINESS','OPEN'),
       ('collab-t1','issue-grain-1','d1',1,'TECHNICAL','有效版本及去重风险','DATA_BP','OPEN');

-- One analysis snapshot, two questions, with specific subject version and hash.
SELECT workbench.open_analysis_review(
 'd1','analysis-1',2,'{"summary":"续约率业务口径待确认；需要核验有效合同版本","evidenceRefs":[{"id":"history1","revision":2,"locator":"history/1#rule"}]}'::jsonb,
 '[
  {"id":"req-business","targetRole":"BUSINESS","question":"按销售还是财务经营主体统计续约率？","issueIds":["issue-semantic-1"]},
  {"id":"req-bp","targetRole":"DATA_BP","question":"核验合同版本、重签去重键、CDC血缘和时效性","issueIds":["issue-grain-1"]}
 ]'::jsonb,'review-1','review-key');

DO $verify$
BEGIN
 IF (SELECT count(*) FROM workbench.collaboration_request WHERE tenant_id='collab-t1' AND demand_id='d1')<>2
 THEN RAISE EXCEPTION 'COLLAB_REQUESTS_NOT_CREATED'; END IF;
 IF (SELECT count(*) FROM workbench.artifact_revision WHERE tenant_id='collab-t1' AND demand_id='d1' AND kind='Analysis')<>1
 THEN RAISE EXCEPTION 'ANALYSIS_SNAPSHOT_NOT_PERSISTED'; END IF;
 IF EXISTS(SELECT 1 FROM workbench.collaboration_request WHERE tenant_id='collab-t1'
  AND (subject_hash IS NULL OR target_actor_id IS NULL))
 THEN RAISE EXCEPTION 'UNBOUND_COLLAB_REQUEST'; END IF;
END $verify$;

-- Reload through new client: no in-memory state is available.
\connect workbench_test postgres 127.0.0.1 5432
SET workbench.tenant_id='collab-t1';
SET workbench.actor_id='requester-1';
SET workbench.actor_role='BUSINESS';
SET workbench.project_ids='["p1"]';
DO $verify$
DECLARE
  r workbench.collaboration_request%ROWTYPE;
  answer1 jsonb; answer2 jsonb;
  failed boolean:=false;
BEGIN
 SELECT * INTO r FROM workbench.collaboration_request
   WHERE tenant_id='collab-t1' AND request_id='req-business';
 IF NOT FOUND OR r.status<>'OPEN' THEN RAISE EXCEPTION 'RESTART_LOST_REQUEST'; END IF;
 BEGIN
   PERFORM workbench.answer_collaboration('req-business',r.subject_revision+1,r.subject_hash,
     '销售经营主体','reply-wrong','reply-wrong-key');
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>'STALE_CONFIRMATION' THEN RAISE; END IF; failed:=true;
 END;
 IF NOT failed THEN RAISE EXCEPTION 'STALE_RESPONSE_ACCEPTED'; END IF;
 answer1:=workbench.answer_collaboration('req-business',r.subject_revision,r.subject_hash,
    '销售经营主体','reply-1','reply-key');
 answer2:=workbench.answer_collaboration('req-business',r.subject_revision,r.subject_hash,
    '销售经营主体','reply-1','reply-key');
 IF answer1 IS DISTINCT FROM answer2 THEN RAISE EXCEPTION 'REPLY_NOT_IDEMPOTENT'; END IF;
 IF (SELECT count(*) FROM workbench.outbox_event WHERE tenant_id='collab-t1'
    AND event_type='collaboration.responded')<>1 THEN
   RAISE EXCEPTION 'DUPLICATE_REPLY_EVENT'; END IF;
 IF (SELECT status FROM workbench.collaboration_request WHERE tenant_id='collab-t1'
   AND request_id='req-business')<>'ANSWERED' THEN
   RAISE EXCEPTION 'REQUEST_NOT_ANSWERED'; END IF;
 IF EXISTS(SELECT 1 FROM workbench.demand WHERE tenant_id='collab-t1'
   AND status='BASELINED') THEN RAISE EXCEPTION 'AUTO_BASELINED'; END IF;
END $verify$;

SET workbench.actor_id='bp-1';
SET workbench.actor_role='DATA_BP';
SET workbench.project_ids='["p1"]';
DO $verify$
DECLARE r workbench.collaboration_request%ROWTYPE; denied boolean:=false;
BEGIN
 SELECT * INTO r FROM workbench.collaboration_request
  WHERE tenant_id='collab-t1' AND request_id='req-business';
 BEGIN
   PERFORM workbench.answer_collaboration('req-business',r.subject_revision,r.subject_hash,
    'BP cannot answer business','hijack-1','hijack-key');
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>'FORBIDDEN' THEN RAISE; END IF; denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'UNAUTHORIZED_ANSWER_ALLOWED'; END IF;
 SELECT * INTO r FROM workbench.collaboration_request
  WHERE tenant_id='collab-t1' AND request_id='req-bp';
 PERFORM workbench.answer_collaboration('req-bp',r.subject_revision,r.subject_hash,
    '必须独立校验去重和有效版本','bp-reply-1','bp-reply-key');
 IF (SELECT count(*) FROM workbench.collaboration_request WHERE tenant_id='collab-t1' AND status='ANSWERED')<>2
 THEN RAISE EXCEPTION 'BP_REPLY_MISSING'; END IF;
END $verify$;

-- Independent second tenant cannot access other tenant requests.
SET workbench.tenant_id='collab-t2';
DO $verify$
DECLARE denied boolean:=false;
BEGIN
 BEGIN
   PERFORM workbench.answer_collaboration('req-bp',2, 'not-real',
      'cross tenant','other-command','other-key');
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'NOT_FOUND' THEN RAISE; END IF; denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'CROSS_TENANT_ANSWER_ALLOWED'; END IF;
END $verify$;
SELECT 'P1_COLLABORATION_RESTART_PASS' AS result;
