-- Native documents remain authoritative. Canonical SHA256 is computed and
-- verified by the same trusted application validator used by SQLite.
SET search_path TO workbench, public;
CREATE TABLE workbench.native_revision (
 tenant_id text NOT NULL, domain_id text NOT NULL CHECK(length(btrim(domain_id))>0),
 kind text NOT NULL CHECK(kind IN ('DataProduct','DataContract')),
 native_id text NOT NULL CHECK(length(btrim(native_id))>0),
 version text NOT NULL CHECK(length(btrim(version))>0),
 content_hash text NOT NULL CHECK(content_hash ~ '^[a-f0-9]{64}$'),
 document jsonb NOT NULL CHECK(jsonb_typeof(document)='object'),
 PRIMARY KEY(tenant_id,kind,native_id,version),
 CHECK(document->>'kind' IS NOT DISTINCT FROM kind),
 CHECK(document->>'id' IS NOT DISTINCT FROM native_id),
 CHECK(document->>'version' IS NOT DISTINCT FROM version),
 CHECK(NOT(document ? 'domain') OR document->>'domain' IS NOT DISTINCT FROM domain_id)
);
ALTER TABLE workbench.native_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE workbench.native_revision FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_bound ON workbench.native_revision
 USING(tenant_id=current_setting('workbench.tenant_id',true))
 WITH CHECK(tenant_id=current_setting('workbench.tenant_id',true));
CREATE TRIGGER native_revision_append_only BEFORE UPDATE OR DELETE ON workbench.native_revision
 FOR EACH ROW EXECUTE FUNCTION workbench.reject_append_only();

CREATE FUNCTION workbench.authorize_native_domain(p_domain text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE domains jsonb;
BEGIN
 IF nullif(btrim(p_domain),'') IS NULL THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN';
 END IF;
 domains:=coalesce(nullif(current_setting('workbench.domain_ids',true),''),'[]')::jsonb;
 IF jsonb_typeof(domains) IS DISTINCT FROM 'array' OR NOT(domains ? p_domain) THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN';
 END IF;
END $$;

CREATE FUNCTION workbench.get_native_revision(p_ref jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.native_revision%ROWTYPE;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_OWNER');
 PERFORM workbench.authorize_native_domain(p_ref->>'domainId');
 SELECT * INTO item FROM workbench.native_revision WHERE tenant_id=ident.tenant
 AND kind=p_ref->>'kind' AND native_id=p_ref->>'id' AND version=p_ref->>'version';
 IF NOT FOUND OR item.domain_id IS DISTINCT FROM p_ref->>'domainId' THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NOT_FOUND';
 END IF;
 IF item.content_hash IS DISTINCT FROM p_ref->>'contentHash' THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NATIVE_HASH_MISMATCH';
 END IF;
 RETURN jsonb_build_object('ref',jsonb_build_object('kind',item.kind,'domainId',item.domain_id,'id',item.native_id,'version',item.version,'contentHash',item.content_hash),'document',item.document,'status','CANDIDATE','authorized',false);
END $$;

CREATE FUNCTION workbench.register_native_revision(p_domain text,p_document jsonb,p_hash text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE ident record; item workbench.native_revision%ROWTYPE; ref jsonb;
 k text; native_key text; ver text;
BEGIN
 SELECT * INTO ident FROM workbench.command_identity('DATA_OWNER');
 PERFORM workbench.authorize_native_domain(p_domain);
 k:=p_document->>'kind'; native_key:=p_document->>'id'; ver:=p_document->>'version';
 IF jsonb_typeof(p_document) IS DISTINCT FROM 'object' OR k IS NULL OR k NOT IN ('DataProduct','DataContract')
 OR nullif(btrim(native_key),'') IS NULL OR nullif(btrim(ver),'') IS NULL
 OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$'
 OR (p_document ? 'domain' AND p_document->>'domain' IS DISTINCT FROM p_domain)
 OR (p_document ? 'tenant' AND p_document->>'tenant' IS DISTINCT FROM ident.tenant)
 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='INVALID_NATIVE_DOCUMENT'; END IF;
 -- Lock the identity, not just a version, to prevent concurrent domain moves.
 PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array('native',ident.tenant,k,native_key)::text,0));
 IF EXISTS(SELECT 1 FROM workbench.native_revision WHERE tenant_id=ident.tenant AND kind=k AND native_id=native_key AND domain_id<>p_domain) THEN
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='FORBIDDEN';
 END IF;
 SELECT * INTO item FROM workbench.native_revision WHERE tenant_id=ident.tenant AND kind=k AND native_id=native_key AND version=ver;
 IF FOUND THEN
  IF item.content_hash IS DISTINCT FROM p_hash OR item.document IS DISTINCT FROM p_document THEN
   RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='NATIVE_VERSION_CONFLICT';
  END IF;
 ELSE
  INSERT INTO workbench.native_revision VALUES(ident.tenant,p_domain,k,native_key,ver,p_hash,p_document);
 END IF;
 ref:=jsonb_build_object('kind',k,'domainId',p_domain,'id',native_key,'version',ver,'contentHash',p_hash);
 RETURN workbench.get_native_revision(ref);
END $$;
REVOKE ALL ON TABLE workbench.native_revision FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.authorize_native_domain(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.get_native_revision(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION workbench.register_native_revision(text,jsonb,text) FROM PUBLIC;
