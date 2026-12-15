-- Candidate domain artifact commands. Trusted gateway validates V1.1 schema
-- and canonical document hash; SQL independently enforces identity and lifecycle.
SET search_path TO workbench, public;

-- Match SQLite's demand-scoped artifact identity. Preserve existing historical rows.
CREATE TABLE workbench.domain_artifact_revision (
 tenant_id text NOT NULL,
 demand_id text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('BusinessIntent','SemanticSpecification','CapabilityAssessment','SolutionProposal')),
 artifact_id text NOT NULL CHECK (length(btrim(artifact_id))>0),
 revision integer NOT NULL CHECK (revision>0),
 document jsonb NOT NULL CHECK (jsonb_typeof(document)='object'),
 content_hash text NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),
 PRIMARY KEY(tenant_id,demand_id,kind,artifact_id,revision),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES workbench.demand(tenant_id,demand_id),
 CHECK ((document->>'tenantId') IS NOT DISTINCT FROM tenant_id),
 CHECK ((document->>'demandId') IS NOT DISTINCT FROM demand_id),
 CHECK ((document->>'id') IS NOT DISTINCT FROM artifact_id),
 CHECK ((document->'revision') IS NOT DISTINCT FROM to_jsonb(revision)),
 CHECK (kind<>'SolutionProposal' OR (document->>'status') IS NOT DISTINCT FROM 'CANDIDATE')
);
ALTER TABLE workbench.domain_artifact_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbench.domain_artifact_revision FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_bound ON workbench.domain_artifact_revision
 USING (tenant_id=current_setting('workbench.tenant_id',true))
 WITH CHECK (tenant_id=current_setting('workbench.tenant_id',true));
CREATE TRIGGER domain_artifact_append_only BEFORE UPDATE OR DELETE ON workbench.domain_artifact_revision
 FOR EACH ROW EXECUTE FUNCTION workbench.reject_append_only();

CREATE FUNCTION workbench.get_domain_artifact(p_demand text,p_kind text,p_id text,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; row workbench.domain_artifact_revision%ROWTYPE;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT * INTO row FROM workbench.domain_artifact_revision WHERE tenant_id=ident.tenant AND demand_id=p_demand
 AND kind=p_kind AND artifact_id=p_id AND revision=p_revision;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 RETURN jsonb_build_object('kind',row.kind,'document',row.document,'contentHash',row.content_hash,'authorized',false);
END $$;

CREATE FUNCTION workbench.save_domain_artifact(p_demand text,p_expected integer,p_command text,p_key text,p_kind text,p_document jsonb,p_hash text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; prior workbench.command_receipt%ROWTYPE;
 fingerprint text; next_revision integer; artifact_key text; result jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 IF nullif(btrim(p_demand),'') IS NULL OR nullif(btrim(p_command),'') IS NULL OR nullif(btrim(p_key),'') IS NULL
 OR p_expected IS NULL OR p_expected<1 OR p_kind IS NULL OR p_kind NOT IN ('BusinessIntent','SemanticSpecification','CapabilityAssessment','SolutionProposal')
 OR jsonb_typeof(p_document) IS DISTINCT FROM 'object' OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$'
 OR p_document->>'tenantId' IS DISTINCT FROM ident.tenant OR p_document->>'demandId' IS DISTINCT FROM p_demand
 OR jsonb_typeof(p_document->'id') IS DISTINCT FROM 'string' OR nullif(btrim(p_document->>'id'),'') IS NULL
 OR (p_kind='SolutionProposal' AND p_document->>'status' IS DISTINCT FROM 'CANDIDATE')
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_DOMAIN_ARTIFACT'; END IF;
 artifact_key:=p_document->>'id';
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('domain-artifact',ident.actor,p_demand,p_expected,p_command,p_kind,p_document,p_hash)::text,'UTF8')),'hex');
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
 IF item.status NOT IN ('ANALYZING','READY_FOR_REVIEW') THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_TRANSITION'; END IF;
 SELECT coalesce(max(revision),0)+1 INTO next_revision FROM workbench.domain_artifact_revision
 WHERE tenant_id=ident.tenant AND demand_id=p_demand AND kind=p_kind AND artifact_id=artifact_key;
 IF p_document->'revision' IS DISTINCT FROM to_jsonb(next_revision)
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='ARTIFACT_REVISION_CONFLICT'; END IF;
 INSERT INTO workbench.domain_artifact_revision(tenant_id,demand_id,kind,artifact_id,revision,document,content_hash)
 VALUES(ident.tenant,p_demand,p_kind,artifact_key,next_revision,p_document,p_hash);
 UPDATE workbench.demand SET revision=revision+1,updated_at=now() WHERE tenant_id=ident.tenant AND demand_id=p_demand RETURNING * INTO item;
 result:=jsonb_build_object('kind',p_kind,'document',p_document,'contentHash',p_hash,'authorized',false);
 INSERT INTO workbench.outbox_event(event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
 VALUES(gen_random_uuid(),ident.tenant,p_demand,item.revision,'domain.artifact_saved',p_command,jsonb_build_object('kind',p_kind,'id',artifact_key,'revision',next_revision,'contentHash',p_hash));
 INSERT INTO workbench.command_receipt(tenant_id,idempotency_key,demand_id,command_id,request_hash,actor_id,response)
 VALUES(ident.tenant,p_key,p_demand,p_command,fingerprint,ident.actor,result);
 RETURN result;
END $$;

REVOKE ALL ON TABLE workbench.domain_artifact_revision FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.get_domain_artifact(text,text,text,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.save_domain_artifact(text,integer,text,text,text,jsonb,text) FROM PUBLIC;
