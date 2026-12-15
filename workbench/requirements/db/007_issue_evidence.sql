-- External verification is performed by the trusted gateway outside a DB transaction.
-- Both phases use the same command identity. The write phase rechecks the live scope.
SET search_path TO workbench, public;
CREATE TABLE workbench.issue_evidence (
 tenant_id text NOT NULL, demand_id text NOT NULL, issue_id text NOT NULL, evidence_id text NOT NULL,
 document jsonb NOT NULL CHECK(jsonb_typeof(document)='object'),
 PRIMARY KEY(tenant_id,demand_id,evidence_id),
 FOREIGN KEY(tenant_id,demand_id,issue_id) REFERENCES workbench.issue_draft(tenant_id,demand_id,issue_id),
 CHECK ((document->>'tenantId') IS NOT DISTINCT FROM tenant_id),
 CHECK ((document->>'demandId') IS NOT DISTINCT FROM demand_id),
 CHECK ((document->>'issueId') IS NOT DISTINCT FROM issue_id),
 CHECK ((document->>'evidenceId') IS NOT DISTINCT FROM evidence_id),
 CHECK ((document->>'assurance') IS NOT DISTINCT FROM 'INDEPENDENT_CHECK'),
 CHECK ((document->'authorized') IS NOT DISTINCT FROM 'false'::jsonb),
 CHECK (coalesce(document->>'outcome','') IN ('PASS','FAIL'))
);
ALTER TABLE workbench.issue_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbench.issue_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_bound ON workbench.issue_evidence
 USING (tenant_id=current_setting('workbench.tenant_id',true))
 WITH CHECK (tenant_id=current_setting('workbench.tenant_id',true));
CREATE TRIGGER issue_evidence_append_only BEFORE UPDATE OR DELETE ON workbench.issue_evidence
 FOR EACH ROW EXECUTE FUNCTION workbench.reject_append_only();

CREATE FUNCTION workbench.prepare_issue_evidence(p_demand text,p_expected integer,p_command text,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; prior workbench.command_receipt%ROWTYPE;
 issue workbench.issue_draft%ROWTYPE; intent jsonb; fingerprint text;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 IF nullif(btrim(p_demand),'') IS NULL OR nullif(btrim(p_command),'') IS NULL OR nullif(btrim(p_key),'') IS NULL
 OR p_expected IS NULL OR p_expected<1 OR jsonb_typeof(p_body) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_body->'issueId') IS DISTINCT FROM 'string' OR nullif(btrim(p_body->>'issueId'),'') IS NULL
 OR jsonb_typeof(p_body->'evidenceId') IS DISTINCT FROM 'string' OR nullif(btrim(p_body->>'evidenceId'),'') IS NULL
 OR jsonb_typeof(p_body->'candidate') IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT'; END IF;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('verify-issue',ident.actor,p_demand,p_expected,p_command,p_body)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(ident.tenant,p_key)::text,0));
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT * INTO prior FROM workbench.command_receipt WHERE tenant_id=ident.tenant AND idempotency_key=p_key;
 IF FOUND THEN
  IF prior.actor_id<>ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
  IF prior.request_hash<>fingerprint THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='IDEMPOTENCY_CONFLICT'; END IF;
  RETURN jsonb_build_object('replayed',true,'evidence',prior.response);
 END IF;
 IF item.revision<>p_expected THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='REVISION_CONFLICT'; END IF;
 IF item.status<>'ANALYZING' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_TRANSITION'; END IF;
 SELECT * INTO issue FROM workbench.issue_draft WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=p_body->>'issueId';
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 SELECT content INTO intent FROM workbench.artifact_revision WHERE tenant_id=ident.tenant AND demand_id=p_demand
 AND kind='IntentDraft' AND artifact_id=p_demand ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR issue.document->'intentRevision' IS DISTINCT FROM intent->'revision'
 OR issue.document->>'intentHash' IS DISTINCT FROM intent->>'contentHash'
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='STALE_INTENT'; END IF;
 RETURN jsonb_build_object('replayed',false,'intentRevision',issue.intent_revision);
END $$;

CREATE FUNCTION workbench.record_issue_evidence(p_demand text,p_expected integer,p_command text,p_key text,p_body jsonb,p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; prepared jsonb; result jsonb; fingerprint text; item workbench.demand%ROWTYPE;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 prepared:=workbench.prepare_issue_evidence(p_demand,p_expected,p_command,p_key,p_body);
 IF prepared->'replayed'='true'::jsonb THEN RETURN prepared->'evidence'; END IF;
 IF jsonb_typeof(p_evidence) IS DISTINCT FROM 'object'
 OR p_evidence->>'tenantId' IS DISTINCT FROM ident.tenant OR p_evidence->>'demandId' IS DISTINCT FROM p_demand
 OR p_evidence->>'assurance' IS DISTINCT FROM 'INDEPENDENT_CHECK'
 OR coalesce(p_evidence->>'outcome','') NOT IN ('PASS','FAIL')
 OR nullif(btrim(p_evidence->>'method'),'') IS NULL OR nullif(btrim(p_evidence->>'locator'),'') IS NULL
 OR coalesce(p_evidence->>'contentHash','') !~ '^[a-f0-9]{64}$'
 OR p_evidence->'sourceId' IS DISTINCT FROM p_body->'candidate'->'sourceId'
 OR p_evidence->'revision' IS DISTINCT FROM p_body->'candidate'->'revision'
 OR p_evidence->'rule' IS DISTINCT FROM p_body->'candidate'->'rule'
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='UNVERIFIED_SOURCE'; END IF;
 result:=p_evidence||jsonb_build_object('evidenceId',p_body->>'evidenceId','issueId',p_body->>'issueId','intentRevision',prepared->'intentRevision','authorized',false);
 INSERT INTO workbench.issue_evidence(tenant_id,demand_id,issue_id,evidence_id,document)
 VALUES(ident.tenant,p_demand,p_body->>'issueId',p_body->>'evidenceId',result);
 UPDATE workbench.demand SET revision=revision+1,updated_at=now() WHERE tenant_id=ident.tenant AND demand_id=p_demand RETURNING * INTO item;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('verify-issue',ident.actor,p_demand,p_expected,p_command,p_body)::text,'UTF8')),'hex');
 INSERT INTO workbench.outbox_event(event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
 VALUES(gen_random_uuid(),ident.tenant,p_demand,item.revision,'evidence.recorded',p_command,
 jsonb_build_object('issueId',p_body->>'issueId','evidenceId',p_body->>'evidenceId','outcome',result->>'outcome'));
 INSERT INTO workbench.command_receipt(tenant_id,idempotency_key,demand_id,command_id,request_hash,actor_id,response)
 VALUES(ident.tenant,p_key,p_demand,p_command,fingerprint,ident.actor,result);
 RETURN result;
END $$;

CREATE FUNCTION workbench.list_issue_evidence(p_demand text,p_issue text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; result jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT coalesce(jsonb_agg(document ORDER BY evidence_id),'[]'::jsonb) INTO result
 FROM workbench.issue_evidence WHERE tenant_id=ident.tenant AND demand_id=p_demand AND issue_id=p_issue;
 RETURN jsonb_build_object('evidence',result);
END $$;
REVOKE ALL ON TABLE workbench.issue_evidence FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.prepare_issue_evidence(text,integer,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.record_issue_evidence(text,integer,text,text,jsonb,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.list_issue_evidence(text,text) FROM PUBLIC;
