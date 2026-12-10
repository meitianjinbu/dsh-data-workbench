-- P1 command adapter: atomic database-side prebaseline commands.
-- Security note: this SQL adapter trusts session identity values. Only a verified,
-- server-side gateway may set these GUCs, using SET LOCAL in a transaction.
-- Do NOT grant direct function execution / arbitrary SQL to model or end users.
SET search_path TO workbench, public;

CREATE FUNCTION command_identity(required_role text)
RETURNS TABLE(tenant text, actor text)
LANGUAGE plpgsql STABLE AS $$
BEGIN
  tenant := nullif(btrim(current_setting('workbench.tenant_id', true)), '');
  actor := nullif(btrim(current_setting('workbench.actor_id', true)), '');
  IF tenant IS NULL OR actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'UNAUTHENTICATED';
  END IF;
  IF current_setting('workbench.actor_role', true) IS DISTINCT FROM required_role THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FORBIDDEN';
  END IF;
  RETURN NEXT;
END $$;

CREATE FUNCTION workbench.authorize_project(p_project text) RETURNS void
LANGUAGE plpgsql STABLE AS $project$
DECLARE grants jsonb;
BEGIN
 BEGIN
  grants := nullif(current_setting('workbench.project_ids',true),'')::jsonb;
 EXCEPTION WHEN invalid_text_representation THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FORBIDDEN';
 END;
 IF p_project IS NULL OR btrim(p_project)='' OR jsonb_typeof(grants) IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FORBIDDEN';
 END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(grants) AS g(value)
  WHERE jsonb_typeof(value)<>'string' OR btrim(value #>> '{}')='') OR NOT (grants ? p_project) THEN
  RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FORBIDDEN';
 END IF;
END $project$;

CREATE FUNCTION submit_demand(
  p_demand_id text, p_title text, p_project_id text, p_command_id text, p_key text,
  p_intake jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  ident record;
  fingerprint text;
  previous workbench.command_receipt%ROWTYPE;
  created workbench.demand%ROWTYPE;
  event_id uuid;
  envelope jsonb;
BEGIN
  SELECT * INTO ident FROM workbench.command_identity('BUSINESS');
  PERFORM workbench.authorize_project(p_project_id);
  IF nullif(btrim(p_demand_id), '') IS NULL OR nullif(btrim(p_title), '') IS NULL
    OR nullif(btrim(p_command_id), '') IS NULL OR nullif(btrim(p_key), '') IS NULL
    OR (p_project_id IS NOT NULL AND nullif(btrim(p_project_id), '') IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_INPUT';
  END IF;
  IF p_intake IS NOT NULL AND
    (jsonb_typeof(p_intake) <> 'object'
      OR coalesce(nullif(btrim(p_intake->>'message'),''),'') = ''
      OR jsonb_typeof(p_intake->'sourceRefs') IS DISTINCT FROM 'array'
      OR jsonb_typeof(p_intake->'attachments') IS DISTINCT FROM 'array') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_INTAKE';
  END IF;
  fingerprint := encode(sha256(convert_to(jsonb_build_object(
    'kind', 'submit', 'actor', ident.actor, 'commandId', p_command_id,
    'demandId', p_demand_id, 'title', p_title, 'projectId', p_project_id,
    'intake', p_intake
  )::text, 'UTF8')), 'hex');

  -- Serializes duplicate idempotency keys across connections. No external call in lock.
  PERFORM pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array(ident.tenant, p_key)::text, 0));
  SELECT * INTO previous FROM workbench.command_receipt
    WHERE tenant_id = ident.tenant AND idempotency_key = p_key;
  IF FOUND THEN
    IF previous.actor_id <> ident.actor THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FORBIDDEN';
    END IF;
    IF previous.request_hash <> fingerprint THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN previous.response;
  END IF;
  IF EXISTS(SELECT 1 FROM workbench.demand
    WHERE tenant_id = ident.tenant AND demand_id = p_demand_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALREADY_EXISTS';
  END IF;
  INSERT INTO workbench.demand
    (tenant_id, demand_id, revision, status, requester_id, title, project_id)
  VALUES (ident.tenant, p_demand_id, 1, 'DRAFT', ident.actor, p_title, p_project_id)
  RETURNING * INTO created;

  -- Persist the rich first business message and its source locators atomically.
  -- This is a provisional source artifact, NOT a formally verified BusinessIntent.
  IF p_intake IS NOT NULL THEN
    INSERT INTO workbench.artifact_revision
      (tenant_id, demand_id, kind, artifact_id, revision, content)
    VALUES (ident.tenant, p_demand_id, 'InitialIntake',
      p_demand_id || ':initial-intake', 1, p_intake);
  END IF;
  event_id := gen_random_uuid();
  INSERT INTO workbench.outbox_event
    (event_id, tenant_id, demand_id, aggregate_revision, event_type, causation_id, payload)
  VALUES (event_id, ident.tenant, p_demand_id, 1, 'demand.created', p_command_id,
    jsonb_build_object('title', p_title, 'projectId', p_project_id,
      'requesterId', ident.actor));
  envelope := jsonb_build_object('demand', to_jsonb(created),
    'event', jsonb_build_object('eventId', event_id, 'type', 'demand.created',
      'tenantId', ident.tenant, 'demandId', p_demand_id, 'aggregateRevision', 1));
  INSERT INTO workbench.command_receipt
    (tenant_id, idempotency_key, demand_id, command_id, request_hash, actor_id, response)
  VALUES (ident.tenant, p_key, p_demand_id, p_command_id, fingerprint, ident.actor, envelope);
  RETURN envelope;
END $$;

CREATE FUNCTION advance_demand(
  p_demand_id text, p_next text, p_expected integer, p_command_id text, p_key text
) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  ident record;
  fingerprint text;
  previous workbench.command_receipt%ROWTYPE;
  item workbench.demand%ROWTYPE;
  event_id uuid;
  envelope jsonb;
  permitted boolean;
BEGIN
  SELECT * INTO ident FROM workbench.command_identity('DATA_BP');
  IF nullif(btrim(p_demand_id), '') IS NULL OR nullif(btrim(p_next), '') IS NULL
    OR nullif(btrim(p_command_id), '') IS NULL OR nullif(btrim(p_key), '') IS NULL
    OR p_expected IS NULL OR p_expected < 1 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_INPUT';
  END IF;
  fingerprint := encode(sha256(convert_to(jsonb_build_object(
    'kind', 'advance', 'actor', ident.actor, 'commandId', p_command_id,
    'demandId', p_demand_id, 'next', p_next, 'expectedRevision', p_expected
  )::text, 'UTF8')), 'hex');
  PERFORM pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array(ident.tenant, p_key)::text, 0));
  SELECT * INTO item FROM workbench.demand
    WHERE tenant_id = ident.tenant AND demand_id = p_demand_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NOT_FOUND';
  END IF;
  PERFORM workbench.authorize_project(item.project_id);
  IF item.bp_id IS NOT NULL AND item.bp_id <> ident.actor THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FORBIDDEN';
  END IF;
  SELECT * INTO previous FROM workbench.command_receipt
    WHERE tenant_id = ident.tenant AND idempotency_key = p_key;
  IF FOUND THEN
    IF previous.actor_id <> ident.actor THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FORBIDDEN';
    END IF;
    IF previous.request_hash <> fingerprint THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN previous.response;
  END IF;
  IF p_next IN ('BASELINED', 'HANDED_OFF', 'FULFILLED', 'CLOSED') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FORMAL_GATE_UNAVAILABLE';
  END IF;
  IF p_expected <> item.revision THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REVISION_CONFLICT';
  END IF;
  permitted := CASE item.status
    WHEN 'DRAFT' THEN p_next IN ('ANALYZING','CANCELLED')
    WHEN 'ANALYZING' THEN p_next IN ('READY_FOR_REVIEW','CANCELLED')
    WHEN 'READY_FOR_REVIEW' THEN p_next IN ('ANALYZING','CANCELLED')
    ELSE false END;
  IF NOT permitted THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_TRANSITION';
  END IF;
  UPDATE workbench.demand
    SET revision = revision + 1, status = p_next,
      bp_id = coalesce(bp_id, ident.actor), updated_at = now()
    WHERE tenant_id = ident.tenant AND demand_id = p_demand_id
    RETURNING * INTO item;
  event_id := gen_random_uuid();
  INSERT INTO workbench.outbox_event
    (event_id, tenant_id, demand_id, aggregate_revision, event_type, causation_id, payload)
  VALUES (event_id, ident.tenant, p_demand_id, item.revision,
    'demand.status_changed', p_command_id,
    jsonb_build_object('next', p_next, 'bpId', item.bp_id));
  envelope := jsonb_build_object('demand', to_jsonb(item),
    'event', jsonb_build_object('eventId', event_id,
      'type', 'demand.status_changed', 'tenantId', ident.tenant,
      'demandId', p_demand_id, 'aggregateRevision', item.revision));
  INSERT INTO workbench.command_receipt
    (tenant_id, idempotency_key, demand_id, command_id, request_hash, actor_id, response)
  VALUES (ident.tenant, p_key, p_demand_id, p_command_id, fingerprint, ident.actor, envelope);
  RETURN envelope;
END $$;
