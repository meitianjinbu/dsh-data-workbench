-- Durable V1.1 D11 CollaborationRequest and version-bound provisional Analysis.
-- TEST/INTERNAL-ONLY: identity currently comes from session GUCs.
-- Do not grant direct SQL function execution to end users or models.
SET search_path TO workbench, public;

ALTER TABLE workbench.collaboration_request
  ADD COLUMN subject_revision integer CHECK (subject_revision > 0),
  ADD COLUMN subject_hash text,
  ADD COLUMN target_actor_id text,
  ADD COLUMN response text,
  ADD COLUMN responded_by text,
  ADD COLUMN responded_at timestamptz;

-- Freeze subject/target/question even as status and response are updated.
CREATE FUNCTION workbench.collaboration_subject_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Collaboration request cannot be deleted';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'response' - 'responded_by' - 'responded_at')
     IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'response' - 'responded_by' - 'responded_at') THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Collaboration subject is immutable';
  END IF;
  IF OLD.status = 'ANSWERED' AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Collaboration answer is immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER collaboration_subject_immutable
BEFORE UPDATE OR DELETE ON workbench.collaboration_request
FOR EACH ROW EXECUTE FUNCTION workbench.collaboration_subject_immutable();

CREATE FUNCTION workbench.open_analysis_review(
 p_demand_id text, p_analysis_id text, p_expected_revision integer,
 p_analysis jsonb, p_questions jsonb, p_command_id text, p_key text
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
 ident record;
 item workbench.demand%ROWTYPE;
 receipt workbench.command_receipt%ROWTYPE;
 fingerprint text;
 subject_hash text;
 question jsonb;
 refs jsonb;
 v_issue_id text;
 role text;
 target_actor text;
 event_id uuid;
 n integer:=0;
 response jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 IF nullif(btrim(p_demand_id),'') IS NULL OR nullif(btrim(p_analysis_id),'') IS NULL
  OR nullif(btrim(p_command_id),'') IS NULL OR nullif(btrim(p_key),'') IS NULL
  OR p_expected_revision IS NULL OR p_expected_revision<1
  OR jsonb_typeof(p_analysis) IS DISTINCT FROM 'object'
  OR jsonb_typeof(p_questions) IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_questions)=0
 THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='INVALID_INPUT'; END IF;
 fingerprint := encode(sha256(convert_to(jsonb_build_object(
  'kind','analysis_review','actor',ident.actor,'demandId',p_demand_id,
  'analysisId',p_analysis_id,'expectedRevision',p_expected_revision,
  'analysis',p_analysis,'questions',p_questions,'commandId',p_command_id
 )::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(ident.tenant,p_key)::text,0));
 SELECT * INTO item FROM workbench.demand
 WHERE tenant_id=ident.tenant AND demand_id=p_demand_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='NOT_FOUND'; END IF;
 IF item.bp_id IS DISTINCT FROM ident.actor THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FORBIDDEN';
 END IF;
 PERFORM workbench.authorize_project(item.project_id);
 SELECT * INTO receipt FROM workbench.command_receipt
 WHERE tenant_id=ident.tenant AND idempotency_key=p_key;
 IF FOUND THEN
  IF receipt.actor_id<>ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FORBIDDEN'; END IF;
  IF receipt.request_hash<>fingerprint THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='IDEMPOTENCY_CONFLICT'; END IF;
  RETURN receipt.response;
 END IF;
 IF item.revision<>p_expected_revision THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='REVISION_CONFLICT';
 END IF;
 IF item.status NOT IN ('ANALYZING','READY_FOR_REVIEW') THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='INVALID_TRANSITION';
 END IF;
 subject_hash:=encode(sha256(convert_to(p_analysis::text,'UTF8')),'hex');
 -- The analysis body is a candidate snapshot; never an approved Agreement.
 INSERT INTO workbench.artifact_revision
 (tenant_id,demand_id,kind,artifact_id,revision,content)
 VALUES (ident.tenant,p_demand_id,'Analysis',p_analysis_id,1,p_analysis);
 FOR question IN SELECT value FROM jsonb_array_elements(p_questions)
 LOOP
  IF jsonb_typeof(question) IS DISTINCT FROM 'object'
    OR nullif(btrim(question->>'id'),'') IS NULL
    OR nullif(btrim(question->>'question'),'') IS NULL
    OR jsonb_typeof(question->'issueIds') IS DISTINCT FROM 'array'
    OR jsonb_array_length(question->'issueIds')=0
  THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='INVALID_INPUT'; END IF;
  role:=question->>'targetRole';
  IF role='BUSINESS' THEN target_actor:=item.requester_id;
  ELSIF role='DATA_BP' THEN target_actor:=item.bp_id;
  ELSE RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='INVALID_TARGET_ROLE'; END IF;
  FOR v_issue_id IN SELECT value #>> '{}' FROM jsonb_array_elements(question->'issueIds')
  LOOP
   IF NOT EXISTS (SELECT 1 FROM workbench.issue
    WHERE tenant_id=ident.tenant AND demand_id=p_demand_id AND issue_id=v_issue_id) THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='ISSUE_REFERENCE_MISSING';
   END IF;
  END LOOP;
  refs:=jsonb_build_array(jsonb_build_object('kind','Analysis','id',p_analysis_id,
    'revision',1,'contentHash',subject_hash));
  INSERT INTO workbench.collaboration_request
    (tenant_id,request_id,demand_id,revision,issue_ids,target_role,
     question,subject_refs,status,subject_revision,subject_hash,target_actor_id)
  VALUES (ident.tenant,question->>'id',p_demand_id,1,question->'issueIds',
    role,question->>'question',refs,'OPEN',p_expected_revision,subject_hash,target_actor);
  event_id:=gen_random_uuid();
  INSERT INTO workbench.outbox_event
    (event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
  VALUES (event_id,ident.tenant,p_demand_id,item.revision,'collaboration.requested',p_command_id,
    jsonb_build_object('requestId',question->>'id','targetRole',role,
       'subjectHash',subject_hash,'analysisId',p_analysis_id));
  n:=n+1;
 END LOOP;
 response:=jsonb_build_object('analysisId',p_analysis_id,'demandId',p_demand_id,
   'subjectRevision',p_expected_revision,'subjectHash',subject_hash,
   'requestCount',n,'authorized',false,'stage','AWAITING_COLLABORATION');
 INSERT INTO workbench.command_receipt
    (tenant_id,idempotency_key,demand_id,command_id,request_hash,actor_id,response)
 VALUES (ident.tenant,p_key,p_demand_id,p_command_id,fingerprint,ident.actor,response);
 RETURN response;
END $$;

CREATE FUNCTION workbench.answer_collaboration(
 p_request_id text,p_subject_revision integer,p_subject_hash text,
 p_answer text,p_command_id text,p_key text
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
 tenant text;
 actor text;
 role text;
 fingerprint text;
 receipt workbench.command_receipt%ROWTYPE;
 item workbench.collaboration_request%ROWTYPE;
 event_id uuid;
 response jsonb;
BEGIN
 tenant:=nullif(btrim(current_setting('workbench.tenant_id',true)),'');
 actor:=nullif(btrim(current_setting('workbench.actor_id',true)),'');
 role:=nullif(btrim(current_setting('workbench.actor_role',true)),'');
 IF tenant IS NULL OR actor IS NULL OR role IS NULL THEN
   RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='UNAUTHENTICATED';
 END IF;
 IF nullif(btrim(p_request_id),'') IS NULL OR p_subject_revision IS NULL
  OR nullif(btrim(p_subject_hash),'') IS NULL OR nullif(btrim(p_answer),'') IS NULL
  OR nullif(btrim(p_command_id),'') IS NULL OR nullif(btrim(p_key),'') IS NULL
 THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='INVALID_INPUT'; END IF;
 fingerprint:=encode(sha256(convert_to(jsonb_build_object(
  'kind','collaboration_answer','actor',actor,'requestId',p_request_id,
  'revision',p_subject_revision,'subjectHash',p_subject_hash,
  'answer',p_answer,'commandId',p_command_id)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(tenant,p_key)::text,0));
 SELECT * INTO item FROM workbench.collaboration_request
 WHERE tenant_id=tenant AND request_id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='NOT_FOUND'; END IF;
 IF item.target_actor_id IS DISTINCT FROM actor OR item.target_role IS DISTINCT FROM role THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FORBIDDEN';
 END IF;
 PERFORM workbench.authorize_project((SELECT d.project_id FROM workbench.demand d WHERE d.tenant_id=item.tenant_id AND d.demand_id=item.demand_id));
 SELECT * INTO receipt FROM workbench.command_receipt
  WHERE tenant_id=tenant AND idempotency_key=p_key;
 IF FOUND THEN
  IF receipt.actor_id<>actor THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FORBIDDEN'; END IF;
  IF receipt.request_hash<>fingerprint THEN
   RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='IDEMPOTENCY_CONFLICT';
  END IF;
  RETURN receipt.response;
 END IF;
 IF item.subject_revision<>p_subject_revision OR item.subject_hash<>p_subject_hash THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='STALE_CONFIRMATION';
 END IF;
 IF item.status<>'OPEN' THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='REQUEST_NOT_OPEN';
 END IF;
 UPDATE workbench.collaboration_request SET status='ANSWERED',
   response=p_answer,responded_by=actor,responded_at=now()
 WHERE tenant_id=tenant AND request_id=p_request_id;
 event_id:=gen_random_uuid();
 INSERT INTO workbench.outbox_event
  (event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
 VALUES (event_id,tenant,item.demand_id,item.subject_revision,
   'collaboration.responded',p_command_id,
   jsonb_build_object('requestId',p_request_id,'actorId',actor,
     'subjectHash',p_subject_hash));
 response:=jsonb_build_object('requestId',p_request_id,'status','ANSWERED',
   'response',p_answer,'actorId',actor,'authorized',false);
 INSERT INTO workbench.command_receipt
 (tenant_id,idempotency_key,demand_id,command_id,request_hash,actor_id,response)
 VALUES (tenant,p_key,item.demand_id,p_command_id,fingerprint,actor,response);
 RETURN response;
END $$;
