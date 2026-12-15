-- Publication storage only. No public publish command until evidence and
-- reservation gates are implemented.
SET search_path TO workbench, public;
CREATE TABLE workbench.native_release (
 tenant_id text NOT NULL,
 kind text NOT NULL DEFAULT 'DataProduct' CHECK(kind='DataProduct'),
 native_id text NOT NULL,
 version text NOT NULL,
 subject_hash text NOT NULL CHECK(subject_hash ~ '^[a-f0-9]{64}$'),
 document jsonb NOT NULL CHECK(jsonb_typeof(document)='object'),
 PRIMARY KEY(tenant_id,native_id,version),
 FOREIGN KEY(tenant_id,kind,native_id,version) REFERENCES workbench.native_revision(tenant_id,kind,native_id,version),
 CHECK(document->>'tenantId' IS NOT DISTINCT FROM tenant_id),
 CHECK(document->'productRef'->>'id' IS NOT DISTINCT FROM native_id),
 CHECK(document->'productRef'->>'version' IS NOT DISTINCT FROM version),
 CHECK(document->>'subjectHash' IS NOT DISTINCT FROM subject_hash),
 CHECK(document->>'status' IS NOT DISTINCT FROM 'PUBLISHED'),
 CHECK(document->'authorized' IS NOT DISTINCT FROM 'true'::jsonb)
);
ALTER TABLE workbench.native_release ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbench.native_release FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_bound ON workbench.native_release
 USING(tenant_id=current_setting('workbench.tenant_id',true))
 WITH CHECK(tenant_id=current_setting('workbench.tenant_id',true));
CREATE TRIGGER native_release_append_only BEFORE UPDATE OR DELETE ON workbench.native_release
 FOR EACH ROW EXECUTE FUNCTION workbench.reject_append_only();

CREATE FUNCTION workbench.native_release_snapshot(p_ref jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; product jsonb; contracts jsonb; releases jsonb; c record;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_OWNER');
 IF p_ref->>'kind' IS DISTINCT FROM 'DataProduct' THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_INPUT';
 END IF;
 product:=workbench.get_native_revision(p_ref);
 -- All referenced contracts must be readable by this owner, including
 -- deprecated ports, matching the shared exact port resolver.
 FOR c IN
  SELECT DISTINCT n.domain_id FROM workbench.native_revision n
  JOIN jsonb_array_elements(coalesce(product->'document'->'inputPorts','[]'::jsonb)||coalesce(product->'document'->'outputPorts','[]'::jsonb)) p(value)
    ON n.native_id=p.value->>'contractId' AND n.version=p.value->>'version'
  WHERE n.tenant_id=ident.tenant AND n.kind='DataContract'
 LOOP
  PERFORM workbench.authorize_native_domain(c.domain_id);
 END LOOP;
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',jsonb_build_object('kind',n.kind,'domainId',n.domain_id,'id',n.native_id,'version',n.version,'contentHash',n.content_hash),'document',n.document,'status','CANDIDATE','authorized',false) ORDER BY n.native_id,n.version),'[]'::jsonb)
 INTO contracts FROM workbench.native_revision n WHERE n.tenant_id=ident.tenant AND n.kind='DataContract'
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(product->'document'->'inputPorts','[]'::jsonb)||coalesce(product->'document'->'outputPorts','[]'::jsonb)) p(value) WHERE n.native_id=p.value->>'contractId' AND n.version=p.value->>'version');
 -- Return only releases matching the declared input contract identities.
 -- The trusted application validates exact hashes and eligibility.
 SELECT coalesce(jsonb_agg(r.document ORDER BY r.native_id,r.version),'[]'::jsonb) INTO releases
 FROM workbench.native_release r WHERE r.tenant_id=ident.tenant
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(r.document->'ports'->'outputPorts','[]'::jsonb)) o(value)
 JOIN jsonb_array_elements(coalesce(product->'document'->'inputPorts','[]'::jsonb)) i(value)
 ON o.value->'contractRef'->>'id'=i.value->>'contractId' AND o.value->'contractRef'->>'version'=i.value->>'version');
 RETURN jsonb_build_object('product',product,'contracts',contracts,'releases',releases);
END $$;
REVOKE ALL ON TABLE workbench.native_release FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.native_release_snapshot(jsonb) FROM PUBLIC;
