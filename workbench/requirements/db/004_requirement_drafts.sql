-- Internal trusted gateway only; do not expose arbitrary SQL or GUCs to users/models.
-- Reuse artifact_revision and existing transaction/receipt/outbox. No formal release.
SET search_path TO workbench, public;

CREATE FUNCTION workbench.get_requirement_draft(p_demand text,p_kind text,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; result jsonb;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 IF p_kind IS NULL OR p_kind NOT IN ('IntentDraft','AgreementDraft') OR p_revision IS NULL OR p_revision<1 THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT';
 END IF;
 SELECT * INTO item FROM workbench.demand WHERE tenant_id=ident.tenant AND demand_id=p_demand;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 PERFORM workbench.authorize_project(item.project_id);
 IF item.bp_id IS DISTINCT FROM ident.actor THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN'; END IF;
 SELECT content INTO result FROM workbench.artifact_revision WHERE tenant_id=ident.tenant AND demand_id=p_demand
  AND kind=p_kind AND artifact_id=p_demand AND revision=p_revision;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND'; END IF;
 RETURN result;
END $$;

CREATE FUNCTION workbench.write_requirement_draft(p_demand text,p_expected integer,p_command text,p_key text,p_kind text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.demand%ROWTYPE; prior workbench.command_receipt%ROWTYPE;
 fingerprint text; next_revision integer; content jsonb; result jsonb; intake jsonb; intent jsonb;
 content_hash text; event_type text;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
 IF nullif(btrim(p_demand),'') IS NULL OR nullif(btrim(p_command),'') IS NULL OR nullif(btrim(p_key),'') IS NULL
  OR p_expected IS NULL OR p_expected<1 OR p_kind IS NULL OR p_kind NOT IN ('IntentDraft','AgreementDraft')
  OR jsonb_typeof(p_body) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT';
 END IF;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_kind,ident.actor,p_demand,p_expected,p_command,p_body)::text,'UTF8')),'hex');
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
 SELECT coalesce(max(revision),0)+1 INTO next_revision FROM workbench.artifact_revision
 WHERE tenant_id=ident.tenant AND demand_id=p_demand AND kind=p_kind AND artifact_id=p_demand;
 IF p_kind='IntentDraft' THEN
  IF item.status<>'ANALYZING' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_TRANSITION'; END IF;
  IF jsonb_typeof(p_body->'goal') IS DISTINCT FROM 'string' OR nullif(btrim(p_body->>'goal'),'') IS NULL
   OR jsonb_typeof(p_body->'consumptionRequirements') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INTENT_DRAFT';
  END IF;
  IF jsonb_array_length(p_body->'consumptionRequirements')=0 OR EXISTS(
   SELECT 1 FROM jsonb_array_elements(p_body->'consumptionRequirements') AS c(value)
    WHERE jsonb_typeof(value->'scenario') IS DISTINCT FROM 'string' OR nullif(btrim(value->>'scenario'),'') IS NULL
  ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INTENT_DRAFT'; END IF;
  SELECT a.content INTO intake FROM workbench.artifact_revision a WHERE tenant_id=ident.tenant AND demand_id=p_demand
   AND kind='InitialIntake' AND artifact_id=p_demand||':initial-intake' AND revision=1;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='MISSING_INTAKE'; END IF;
  content:=jsonb_build_object('goal',p_body->'goal','consumptionRequirements',p_body->'consumptionRequirements',
    'intakeHash',encode(sha256(convert_to(intake::text,'UTF8')),'hex'),'authorId',ident.actor,'status','DRAFT','authorized',false);
  event_type:='intent.updated';
 ELSE
  IF item.status NOT IN ('ANALYZING','READY_FOR_REVIEW') THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_TRANSITION'; END IF;
  SELECT a.content INTO intent FROM workbench.artifact_revision a WHERE tenant_id=ident.tenant AND demand_id=p_demand
   AND kind='IntentDraft' AND artifact_id=p_demand ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR intent->'revision' IS DISTINCT FROM p_body->'intentRevision' OR intent->>'contentHash' IS DISTINCT FROM p_body->>'intentHash'
   THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='STALE_INTENT'; END IF;
  IF jsonb_typeof(p_body->'components') IS DISTINCT FROM 'array' OR jsonb_typeof(p_body->'packages') IS DISTINCT FROM 'array'
   THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_COMPONENTS'; END IF;
  IF jsonb_array_length(p_body->'components')=0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_body->'packages') AS p(value)
   WHERE value->'authorized' IS DISTINCT FROM 'false'::jsonb) THEN
   RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_COMPONENTS'; END IF;
  content:=jsonb_build_object('demandId',p_demand,'revision',next_revision,'intentRevision',intent->'revision',
   'intentHash',intent->'contentHash','consumptionRequirements',intent->'consumptionRequirements',
   'components',p_body->'components','packages',p_body->'packages','authorId',ident.actor,'status','DRAFT','authorized',false);
  IF p_body ? 'nativeContracts' THEN content:=content||jsonb_build_object('nativeContracts',p_body->'nativeContracts'); END IF;
  event_type:='agreement.draft_updated';
 END IF;
 -- PG legacy artifact hashes use jsonb text, not the native-document canonical SHA-256.
 content_hash:=encode(sha256(convert_to(content::text,'UTF8')),'hex');
 result:=content||jsonb_build_object('demandId',p_demand,'revision',next_revision,'contentHash',content_hash);
 INSERT INTO workbench.artifact_revision(tenant_id,demand_id,kind,artifact_id,revision,content)
 VALUES(ident.tenant,p_demand,p_kind,p_demand,next_revision,result);
 UPDATE workbench.demand SET revision=revision+1,updated_at=now() WHERE tenant_id=ident.tenant AND demand_id=p_demand RETURNING * INTO item;
 INSERT INTO workbench.outbox_event(event_id,tenant_id,demand_id,aggregate_revision,event_type,causation_id,payload)
 VALUES(gen_random_uuid(),ident.tenant,p_demand,item.revision,event_type,p_command,jsonb_build_object('revision',next_revision,'contentHash',content_hash));
 INSERT INTO workbench.command_receipt(tenant_id,idempotency_key,demand_id,command_id,request_hash,actor_id,response)
 VALUES(ident.tenant,p_key,p_demand,p_command,fingerprint,ident.actor,result);
 RETURN result;
END $$;

CREATE FUNCTION workbench.save_intent_draft(p_demand text,p_expected integer,p_command text,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE sql AS $$ SELECT workbench.write_requirement_draft(p_demand,p_expected,p_command,p_key,'IntentDraft',p_body) $$;
CREATE FUNCTION workbench.save_agreement_draft(p_demand text,p_expected integer,p_command text,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE sql AS $$ SELECT workbench.write_requirement_draft(p_demand,p_expected,p_command,p_key,'AgreementDraft',p_body) $$;

REVOKE ALL ON FUNCTION workbench.get_requirement_draft(text,text,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.write_requirement_draft(text,integer,text,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.save_intent_draft(text,integer,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.save_agreement_draft(text,integer,text,text,jsonb) FROM PUBLIC;
