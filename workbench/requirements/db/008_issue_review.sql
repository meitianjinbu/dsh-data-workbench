-- Trusted gateway computes domain checks. SQL locks and rechecks the exact
-- raw snapshot before any formal mutation. Never expose these functions to AI.
SET search_path TO workbench, public;
CREATE TABLE workbench.issue_obligation_set (
 tenant_id text NOT NULL,demand_id text NOT NULL,issue_id text NOT NULL,
 revision integer NOT NULL CHECK(revision>0),document jsonb NOT NULL,
 PRIMARY KEY(tenant_id,demand_id,issue_id,revision),
 FOREIGN KEY(tenant_id,demand_id,issue_id) REFERENCES workbench.issue_draft(tenant_id,demand_id,issue_id),
 CHECK(jsonb_typeof(document)='object'),
 CHECK((document->'revision') IS NOT DISTINCT FROM to_jsonb(revision)),
 CHECK((document->'authorized') IS NOT DISTINCT FROM 'false'::jsonb)
);
CREATE TABLE workbench.issue_review_decision (
 tenant_id text NOT NULL,demand_id text NOT NULL,issue_id text NOT NULL,decision_id text NOT NULL,
 document jsonb NOT NULL,
 PRIMARY KEY(tenant_id,demand_id,decision_id),
 FOREIGN KEY(tenant_id,demand_id,issue_id) REFERENCES workbench.issue_draft(tenant_id,demand_id,issue_id),
 CHECK(jsonb_typeof(document)='object'),
 CHECK((document->>'decisionId') IS NOT DISTINCT FROM decision_id),
 CHECK((document->'authorized') IS NOT DISTINCT FROM 'false'::jsonb)
);
DO $$ DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['issue_obligation_set','issue_review_decision'] LOOP
 EXECUTE format('ALTER TABLE workbench.%I ENABLE ROW LEVEL SECURITY',tab);
 EXECUTE format('ALTER TABLE workbench.%I FORCE ROW LEVEL SECURITY',tab);
 EXECUTE format('CREATE POLICY tenant_bound ON workbench.%I USING (tenant_id=current_setting(''workbench.tenant_id'',true)) WITH CHECK (tenant_id=current_setting(''workbench.tenant_id'',true))',tab);
 EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON workbench.%I FOR EACH ROW EXECUTE FUNCTION workbench.reject_append_only()',tab);
 EXECUTE format('REVOKE ALL ON TABLE workbench.%I FROM PUBLIC',tab);
 END LOOP;
END $$;

CREATE FUNCTION workbench.issue_review_snapshot(p_demand text,p_issue text,p_decision text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; issue workbench.issue_draft%ROWTYPE;
 intent jsonb; evidence jsonb; requests jsonb; obligations jsonb; review jsonb; subject jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT * INTO issue FROM workbench.issue_draft WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=p_issue;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 SELECT content INTO intent FROM workbench.artifact_revision WHERE tenant_id=ident.tenant AND demand_id=p_demand
 AND kind='IntentDraft' AND artifact_id=p_demand ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR issue.document->'intentRevision' IS DISTINCT FROM intent->'revision'
 OR issue.document->>'intentHash' IS DISTINCT FROM intent->>'contentHash'
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='STALE_INTENT'; END IF;
 IF item.status<>'ANALYZING' OR issue.document->>'status'<>'VERIFYING'
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_TRANSITION'; END IF;
 SELECT coalesce(jsonb_agg(document ORDER BY evidence_id),'[]'::jsonb) INTO evidence
 FROM workbench.issue_evidence WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=p_issue;
 -- Legacy collaboration answers lock their request rows, not the demand.
 -- Acquire those same locks so a reviewed request cannot change during commit.
 PERFORM 1 FROM workbench.collaboration_request WHERE tenant_id=ident.tenant AND demand_id=p_demand
 AND issue_ids @> jsonb_build_array(p_issue) ORDER BY request_id FOR UPDATE;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY request_id),'[]'::jsonb) INTO requests
 FROM workbench.collaboration_request q WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_ids @> jsonb_build_array(p_issue);
 SELECT document INTO obligations FROM workbench.issue_obligation_set WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=p_issue ORDER BY revision DESC LIMIT 1;
 IF p_decision IS NOT NULL THEN
 SELECT document INTO review FROM workbench.issue_review_decision WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=p_issue AND decision_id=p_decision;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 END IF;
 subject:=jsonb_build_object('tenantId',ident.tenant,'projectId',item.project_id,'demandId',p_demand,'aggregateRevision',item.revision,
 'issue',issue.document,'evidence',evidence,'requests',requests,'obligationSet',obligations);
 RETURN jsonb_build_object('subject',subject,'review',review);
END $$;

CREATE FUNCTION workbench.issue_review_receipt(p_demand text,p_expected integer,p_command text,p_key text,p_operation text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; prior workbench.command_receipt%ROWTYPE; fingerprint text;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 IF nullif(btrim(p_demand),'') IS NULL OR nullif(btrim(p_command),'') IS NULL OR nullif(btrim(p_key),'') IS NULL
 OR p_expected IS NULL OR p_expected<1 OR p_operation IS NULL OR p_operation NOT IN ('OBLIGATIONS','REVIEW','RESOLVE')
 OR jsonb_typeof(p_body) IS DISTINCT FROM 'object' OR nullif(btrim(p_body->>'issueId'),'') IS NULL
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT'; END IF;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('issue-review',p_operation,ident.actor,p_demand,p_expected,p_command,p_body)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(ident.tenant,p_key)::text,0));
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT * INTO prior FROM workbench.command_receipt WHERE tenant_id=ident.tenant AND idempotency_key=p_key;
 IF FOUND THEN
 IF prior.actor_id<>ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 IF prior.request_hash<>fingerprint THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='IDEMPOTENCY_CONFLICT'; END IF;
 RETURN jsonb_build_object('replayed',true,'response',prior.response);
 END IF;
 IF item.revision<>p_expected THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='REVISION_CONFLICT'; END IF;
 RETURN jsonb_build_object('replayed',false);
END $$;

CREATE FUNCTION workbench.write_issue_review(p_demand text,p_expected integer,p_command text,p_key text,p_operation text,p_body jsonb,p_computed jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; receipt jsonb; snapshot jsonb; raw jsonb; result jsonb;
 issue_key text; decision_key text; next_revision integer; fingerprint text; event_type text; review jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 receipt:=workbench.issue_review_receipt(p_demand,p_expected,p_command,p_key,p_operation,p_body);
 IF receipt->'replayed'='true'::jsonb THEN RETURN receipt->'response'; END IF;
 issue_key:=p_body->>'issueId'; decision_key:=p_body->>'decisionId';
 snapshot:=workbench.issue_review_snapshot(p_demand,issue_key,CASE WHEN p_operation='RESOLVE' THEN decision_key ELSE NULL END);
 raw:=snapshot->'subject';
 IF p_operation='OBLIGATIONS' THEN
 IF jsonb_typeof(p_body->'obligations') IS DISTINCT FROM 'array' OR jsonb_array_length(p_body->'obligations')=0
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT'; END IF;
 SELECT coalesce(max(revision),0)+1 INTO next_revision FROM workbench.issue_obligation_set WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=issue_key;
 result:=jsonb_build_object('revision',next_revision,'intentRevision',raw->'issue'->'intentRevision','obligations',p_body->'obligations','authorId',ident.actor,'authorized',false);
 INSERT INTO workbench.issue_obligation_set VALUES(ident.tenant,p_demand,issue_key,next_revision,result);
 event_type:='issue.obligations_updated';
 ELSE
 IF p_computed->'raw' IS DISTINCT FROM raw THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='STALE_CONFIRMATION'; END IF;
 IF nullif(btrim(decision_key),'') IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT'; END IF;
 IF p_operation='REVIEW' THEN
 IF (p_computed->'subject'-'obligationCheck') IS DISTINCT FROM raw OR coalesce(p_body->>'subjectHash','') !~ '^[a-f0-9]{64}$'
 OR coalesce(p_body->>'choice','') NOT IN ('ACCEPT','REJECT') OR nullif(btrim(p_body->>'reason'),'') IS NULL
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT'; END IF;
 result:=jsonb_build_object('decisionId',decision_key,'subject',p_computed->'subject','subjectHash',p_body->>'subjectHash','choice',p_body->>'choice',
 'reason',p_body->>'reason','actorId',ident.actor,'recordedAt',now(),'authorized',false);
 IF p_body ? 'counterevidenceDispositions' THEN result:=result||jsonb_build_object('counterevidenceDispositions',p_body->'counterevidenceDispositions'); END IF;
 INSERT INTO workbench.issue_review_decision VALUES(ident.tenant,p_demand,issue_key,decision_key,result);
 event_type:='issue.review_recorded';
 ELSE
 review:=snapshot->'review';
 IF p_computed->'review' IS DISTINCT FROM review OR review->>'choice' IS DISTINCT FROM 'ACCEPT'
 OR review->>'actorId' IS DISTINCT FROM ident.actor
 OR (review->'subject'-'obligationCheck'-'aggregateRevision') IS DISTINCT FROM (raw-'aggregateRevision')
 OR (review->'subject'->>'aggregateRevision')::integer+1<>p_expected
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(raw->'requests') q WHERE q->>'status'='OPEN')
 OR coalesce(p_computed->>'subjectHash','') !~ '^[a-f0-9]{64}$' OR coalesce(p_computed->>'reviewHash','') !~ '^[a-f0-9]{64}$'
 OR nullif(btrim(p_computed->>'authorizationId'),'') IS NULL
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='ISSUE_GATE_REQUIRED'; END IF;
 result:=(raw->'issue')||jsonb_build_object('status','RESOLVED','revision',(raw->'issue'->>'revision')::integer+1,'authorized',true,
 'resolution',jsonb_build_object('decisionId',decision_key,'subjectHash',p_computed->>'subjectHash','reviewHash',p_computed->>'reviewHash','authorizationId',p_computed->>'authorizationId'));
 UPDATE workbench.issue_draft SET document=result WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=issue_key;
 event_type:='issue.transitioned';
 END IF;
 END IF;
 UPDATE workbench.demand SET revision=revision+1,updated_at=now() WHERE tenant_id=ident.tenant AND demand_id=p_demand RETURNING * INTO item;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('issue-review',p_operation,ident.actor,p_demand,p_expected,p_command,p_body)::text,'UTF8')),'hex');
 INSERT INTO workbench.outbox_event(event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
 VALUES(gen_random_uuid(),ident.tenant,p_demand,item.revision,event_type,p_command,jsonb_build_object('issueId',issue_key,'operation',p_operation,'decisionId',decision_key,'revision',result->'revision'));
 INSERT INTO workbench.command_receipt(tenant_id,idempotency_key,demand_id,command_id,request_hash,actor_id,response)
 VALUES(ident.tenant,p_key,p_demand,p_command,fingerprint,ident.actor,result);
 RETURN result;
END $$;

CREATE FUNCTION workbench.get_issue_review(p_demand text,p_decision text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; result jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT document INTO result FROM workbench.issue_review_decision WHERE tenant_id=ident.tenant AND demand_id=p_demand AND decision_id=p_decision;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION workbench.issue_review_snapshot(text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.issue_review_receipt(text,integer,text,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.write_issue_review(text,integer,text,text,text,jsonb,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.get_issue_review(text,text) FROM PUBLIC;
