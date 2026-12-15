-- Requirement Spec V1.1: selective persistence, not an authorization grant.
-- The gateway must bind workbench.tenant_id from a verified principal for each transaction.
CREATE SCHEMA IF NOT EXISTS workbench;
SET search_path TO workbench, public;

CREATE TABLE demand (
  tenant_id text NOT NULL CHECK (length(trim(tenant_id)) > 0),
  demand_id text NOT NULL CHECK (length(trim(demand_id)) > 0),
  revision integer NOT NULL CHECK (revision > 0),
  project_id text,
  requester_id text NOT NULL CHECK (length(trim(requester_id)) > 0),
  bp_id text,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  status text NOT NULL CHECK (status IN
    ('DRAFT','ANALYZING','READY_FOR_REVIEW','BASELINED','HANDED_OFF','FULFILLED','CLOSED','CANCELLED')),
  route text CHECK (route IN ('R0','R1','R2','R3')),
  depth text CHECK (depth IN ('M0','M1','M2','M3')),
  demand_type text CHECK (demand_type IN ('T1','T2','T3','T4','T5','T6','T7')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, demand_id)
);

CREATE TABLE issue (
  tenant_id text NOT NULL,
  issue_id text NOT NULL,
  demand_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  type text NOT NULL CHECK (type IN
    ('INTENT','SEMANTIC','DATA','CALCULATION','TECHNICAL','SERVICE','RESPONSIBILITY')),
  description text NOT NULL CHECK (length(trim(description)) > 0),
  owner_role text NOT NULL CHECK (owner_role IN ('AI','BUSINESS','DATA_BP','AUTHORITY_OWNER')),
  status text NOT NULL CHECK (status IN
    ('OPEN','INVESTIGATING','WAITING_DECISION','VERIFYING','RESOLVED','DEFERRED','NOT_APPLICABLE')),
  affected_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(affected_refs)='array'),
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(evidence_refs)='array'),
  blocking_actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(blocking_actions)='array'),
  resolution_condition text NOT NULL DEFAULT '',
  resolution_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(resolution_refs)='array'),
  defer_reason text,
  defer_until timestamptz,
  PRIMARY KEY (tenant_id, issue_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);

CREATE TABLE collaboration_request (
  tenant_id text NOT NULL,
  request_id text NOT NULL,
  demand_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  issue_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(issue_ids)='array'),
  target_role text NOT NULL,
  question text NOT NULL,
  subject_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(subject_refs)='array'),
  status text NOT NULL CHECK (status IN ('OPEN','ANSWERED','CANCELLED','STALE')),
  PRIMARY KEY (tenant_id, request_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);

-- D03–D06, D09 and D12 are versioned data. A new revision is an INSERT, never an UPDATE.
CREATE TABLE artifact_revision (
  tenant_id text NOT NULL,
  demand_id text NOT NULL,
  kind text NOT NULL,
  artifact_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  content jsonb NOT NULL CHECK (jsonb_typeof(content)='object'),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, kind, artifact_id, revision),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);

CREATE TABLE source_material (
  tenant_id text NOT NULL,
  source_id text NOT NULL,
  source_uri text NOT NULL,
  version_ref text,
  content_hash text NOT NULL,
  media_type text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, source_id)
);
CREATE TABLE source_demand_link (
  tenant_id text NOT NULL,
  source_id text NOT NULL,
  demand_id text NOT NULL,
  PRIMARY KEY (tenant_id, source_id, demand_id),
  FOREIGN KEY (tenant_id, source_id) REFERENCES source_material (tenant_id, source_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);

CREATE TABLE decision (
  tenant_id text NOT NULL,
  decision_id text NOT NULL,
  demand_id text NOT NULL,
  subject_ref jsonb NOT NULL,
  subject_hash text NOT NULL,
  authority_id text NOT NULL,
  authority_role text NOT NULL,
  choice text NOT NULL,
  rationale text NOT NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  decided_at timestamptz NOT NULL,
  supersedes jsonb,
  PRIMARY KEY (tenant_id, decision_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);
CREATE TABLE evidence (
  tenant_id text NOT NULL,
  evidence_id text NOT NULL,
  demand_id text NOT NULL,
  subject_ref jsonb NOT NULL,
  source_ref jsonb NOT NULL,
  method_ref jsonb,
  scope jsonb NOT NULL,
  observation jsonb NOT NULL,
  observed_at timestamptz NOT NULL,
  expires_at timestamptz,
  PRIMARY KEY (tenant_id, evidence_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);
CREATE TABLE verification_result (
  tenant_id text NOT NULL,
  result_id text NOT NULL,
  demand_id text NOT NULL,
  obligation_ref jsonb NOT NULL,
  subject_ref jsonb NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('PASS','FAIL','UNKNOWN','NOT_APPLICABLE')),
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  method_ref jsonb,
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, result_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);
CREATE TABLE handoff_record (
  tenant_id text NOT NULL,
  record_id text NOT NULL,
  demand_id text NOT NULL,
  agreement_ref jsonb NOT NULL,
  component_ref jsonb NOT NULL,
  target text NOT NULL,
  package_snapshot jsonb NOT NULL,
  handed_off_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, record_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);
CREATE TABLE dependency_edge (
  tenant_id text NOT NULL,
  edge_id text NOT NULL,
  demand_id text NOT NULL,
  from_ref jsonb NOT NULL,
  to_ref jsonb NOT NULL,
  relation text NOT NULL,
  effective_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, edge_id),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);
CREATE TABLE command_receipt (
  tenant_id text NOT NULL,
  idempotency_key text NOT NULL,
  demand_id text,
  command_id text NOT NULL,
  request_hash text NOT NULL,
  actor_id text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, idempotency_key),
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);
CREATE TABLE outbox_event (
  event_id uuid NOT NULL PRIMARY KEY,
  tenant_id text NOT NULL,
  demand_id text NOT NULL,
  aggregate_revision integer NOT NULL CHECK (aggregate_revision > 0),
  event_type text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  causation_id text NOT NULL,
  payload jsonb NOT NULL,
  delivery_attempts integer NOT NULL DEFAULT 0 CHECK (delivery_attempts >= 0),
  delivered_at timestamptz,
  FOREIGN KEY (tenant_id, demand_id) REFERENCES demand (tenant_id, demand_id)
);
CREATE INDEX outbox_pending ON outbox_event(occurred_at, event_id) WHERE delivered_at IS NULL;

CREATE FUNCTION reject_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'This record is append-only; insert a new revision or event';
END $$;
CREATE TRIGGER artifact_revision_append_only BEFORE UPDATE OR DELETE ON artifact_revision
FOR EACH ROW EXECUTE FUNCTION reject_append_only();
CREATE TRIGGER decision_append_only BEFORE UPDATE OR DELETE ON decision
FOR EACH ROW EXECUTE FUNCTION reject_append_only();
CREATE TRIGGER evidence_append_only BEFORE UPDATE OR DELETE ON evidence
FOR EACH ROW EXECUTE FUNCTION reject_append_only();
CREATE TRIGGER verification_result_append_only BEFORE UPDATE OR DELETE ON verification_result
FOR EACH ROW EXECUTE FUNCTION reject_append_only();
CREATE TRIGGER handoff_record_append_only BEFORE UPDATE OR DELETE ON handoff_record
FOR EACH ROW EXECUTE FUNCTION reject_append_only();
CREATE TRIGGER command_receipt_append_only BEFORE UPDATE OR DELETE ON command_receipt
FOR EACH ROW EXECUTE FUNCTION reject_append_only();

CREATE FUNCTION outbox_payload_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Outbox entries cannot be deleted';
  END IF;
  IF (to_jsonb(NEW) - 'delivered_at' - 'delivery_attempts')
    IS DISTINCT FROM (to_jsonb(OLD) - 'delivered_at' - 'delivery_attempts') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Outbox event facts cannot change';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER outbox_payload_immutable BEFORE UPDATE OR DELETE ON outbox_event
FOR EACH ROW EXECUTE FUNCTION outbox_payload_immutable();

-- Row-level defense in depth. The application must SET LOCAL workbench.tenant_id
-- from a verified identity context and use a non-owner/non-superuser connection.
-- RLS is NOT sufficient to authenticate an actor and does not grant access by itself.
DO $$ DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY[
    'demand','issue','collaboration_request','artifact_revision','source_material',
    'source_demand_link','decision','evidence','verification_result',
    'handoff_record','dependency_edge','command_receipt','outbox_event']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tab);
    EXECUTE format(
      'CREATE POLICY tenant_bound ON %I USING (tenant_id = current_setting(''workbench.tenant_id'', true)) WITH CHECK (tenant_id = current_setting(''workbench.tenant_id'', true))',
      tab);
  END LOOP;
END $$;
