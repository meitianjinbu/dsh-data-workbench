-- Demand-scoped issue draft projection, matching SQLite provisional workflow.
-- Existing V1.1 issue rows are retained; no migration invents missing intent hashes.
SET search_path TO workbench, public;
CREATE TABLE workbench.issue_draft (
 tenant_id text NOT NULL, demand_id text NOT NULL, issue_id text NOT NULL,
 intent_revision integer NOT NULL CHECK(intent_revision>0),
 document jsonb NOT NULL CHECK(jsonb_typeof(document)='object'),
 PRIMARY KEY(tenant_id,demand_id,issue_id),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES workbench.demand(tenant_id,demand_id),
 CHECK ((document->>'id') IS NOT DISTINCT FROM issue_id),
 CHECK ((document->>'demandId') IS NOT DISTINCT FROM demand_id),
 CHECK ((document->'intentRevision') IS NOT DISTINCT FROM to_jsonb(intent_revision)),
 CHECK ((document->>'status') IN ('OPEN','INVESTIGATING','WAITING_DECISION','VERIFYING','RESOLVED','DEFERRED','NOT_APPLICABLE'))
);
ALTER TABLE workbench.issue_draft ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbench.issue_draft FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_bound ON workbench.issue_draft
 USING (tenant_id=current_setting('workbench.tenant_id',true))
 WITH CHECK (tenant_id=current_setting('workbench.tenant_id',true));

CREATE FUNCTION workbench.write_issue_draft(p_demand text,p_expected integer,p_command text,p_key text,p_operation text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; prior workbench.command_receipt%ROWTYPE;
 issue workbench.issue_draft%ROWTYPE; intent jsonb; issue_key text; fingerprint text;
 result jsonb; event_type text; event_payload jsonb; next_status text;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 IF nullif(btrim(p_demand),'') IS NULL OR nullif(btrim(p_command),'') IS NULL OR nullif(btrim(p_key),'') IS NULL
 OR p_expected IS NULL OR p_expected<1 OR p_operation IS NULL OR p_operation NOT IN ('REPORT','ADVANCE')
 OR jsonb_typeof(p_body) IS DISTINCT FROM 'object' OR jsonb_typeof(p_body->'issueId') IS DISTINCT FROM 'string'
 OR nullif(btrim(p_body->>'issueId'),'') IS NULL
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT'; END IF;
 issue_key:=p_body->>'issueId';
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('issue-draft',p_operation,ident.actor,p_demand,p_expected,p_command,p_body)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(ident.tenant,p_key)::text,0));
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT * INTO prior FROM workbench.command_receipt WHERE tenant_id=ident.tenant AND idempotency_key=p_key;
 IF FOUND THEN
  IF prior.actor_id<>ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
  IF prior.request_hash<>fingerprint THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='IDEMPOTENCY_CONFLICT'; END IF;
  RETURN prior.response;
 END IF;
 IF item.revision<>p_expected THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='REVISION_CONFLICT'; END IF;
 IF item.status<>'ANALYZING' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_TRANSITION'; END IF;
 SELECT content INTO intent FROM workbench.artifact_revision WHERE tenant_id=ident.tenant AND demand_id=p_demand
 AND kind='IntentDraft' AND artifact_id=p_demand ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='STALE_INTENT'; END IF;
 IF p_operation='REPORT' THEN
  IF jsonb_typeof(p_body->'question') IS DISTINCT FROM 'string' OR nullif(btrim(p_body->>'question'),'') IS NULL
  OR jsonb_typeof(p_body->'intentHash') IS DISTINCT FROM 'string' OR nullif(btrim(p_body->>'intentHash'),'') IS NULL
  OR jsonb_typeof(p_body->'intentRevision') IS DISTINCT FROM 'number'
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_ISSUE_DRAFT'; END IF;
  IF p_body->'intentRevision' IS DISTINCT FROM intent->'revision' OR p_body->>'intentHash' IS DISTINCT FROM intent->>'contentHash'
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='STALE_INTENT'; END IF;
  IF EXISTS(SELECT 1 FROM workbench.issue_draft WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=issue_key)
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='ISSUE_EXISTS'; END IF;
  result:=jsonb_build_object('id',issue_key,'demandId',p_demand,'intentRevision',intent->'revision','intentHash',intent->>'contentHash',
   'question',p_body->>'question','status','OPEN','revision',1,'authorId',ident.actor,'authorized',false);
  INSERT INTO workbench.issue_draft(tenant_id,demand_id,issue_id,intent_revision,document)
  VALUES(ident.tenant,p_demand,issue_key,(intent->>'revision')::integer,result);
  event_type:='issue.opened'; event_payload:=jsonb_build_object('issueId',issue_key,'intentRevision',intent->'revision');
 ELSE
  SELECT * INTO issue FROM workbench.issue_draft WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=issue_key;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
  IF issue.document->'intentRevision' IS DISTINCT FROM intent->'revision' OR issue.document->>'intentHash' IS DISTINCT FROM intent->>'contentHash'
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='STALE_INTENT'; END IF;
  IF issue.document->'revision' IS DISTINCT FROM p_body->'expectedIssueRevision'
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='REVISION_CONFLICT'; END IF;
  next_status:=p_body->>'next';
  IF next_status IN ('RESOLVED','DEFERRED','NOT_APPLICABLE','WAITING_DECISION')
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='ISSUE_GATE_REQUIRED'; END IF;
  IF jsonb_typeof(p_body->'reason') IS DISTINCT FROM 'string' OR nullif(btrim(p_body->>'reason'),'') IS NULL
   OR next_status IS NULL OR NOT (
     (issue.document->>'status'='OPEN' AND next_status='INVESTIGATING') OR
     (issue.document->>'status'='INVESTIGATING' AND next_status='VERIFYING') OR
     (issue.document->>'status'='WAITING_DECISION' AND next_status IN ('INVESTIGATING','VERIFYING')) OR
     (issue.document->>'status'='VERIFYING' AND next_status='INVESTIGATING'))
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_TRANSITION'; END IF;
  IF EXISTS(SELECT 1 FROM workbench.collaboration_request WHERE tenant_id=ident.tenant AND demand_id=p_demand
   AND status='OPEN' AND issue_ids @> jsonb_build_array(issue_key))
  THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='COLLABORATION_PENDING'; END IF;
  result:=issue.document||jsonb_build_object('status',next_status,'revision',(issue.document->>'revision')::integer+1,'authorized',false);
  UPDATE workbench.issue_draft SET document=result WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=issue_key;
  event_type:='issue.transitioned'; event_payload:=jsonb_build_object('issueId',issue_key,'from',issue.document->>'status','to',next_status,
   'issueRevision',result->'revision','reason',p_body->>'reason','actorId',ident.actor);
 END IF;
 UPDATE workbench.demand SET revision=revision+1,updated_at=now() WHERE tenant_id=ident.tenant AND demand_id=p_demand RETURNING * INTO item;
 INSERT INTO workbench.outbox_event(event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
 VALUES(gen_random_uuid(),ident.tenant,p_demand,item.revision,event_type,p_command,event_payload);
 INSERT INTO workbench.command_receipt(tenant_id,idempotency_key,demand_id,command_id,request_hash,actor_id,response)
 VALUES(ident.tenant,p_key,p_demand,p_command,fingerprint,ident.actor,result);
 RETURN result;
END $$;

CREATE FUNCTION workbench.list_issue_drafts(p_demand text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; latest integer; result jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT max(revision) INTO latest FROM workbench.artifact_revision WHERE tenant_id=ident.tenant AND demand_id=p_demand
 AND kind='IntentDraft' AND artifact_id=p_demand;
 SELECT coalesce(jsonb_agg(document||jsonb_build_object('stale',intent_revision IS DISTINCT FROM latest) ORDER BY issue_id),'[]'::jsonb)
 INTO result FROM workbench.issue_draft WHERE tenant_id=ident.tenant AND demand_id=p_demand;
 RETURN jsonb_build_object('issues',result);
END $$;
REVOKE ALL ON TABLE workbench.issue_draft FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.write_issue_draft(text,integer,text,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.list_issue_drafts(text) FROM PUBLIC;
