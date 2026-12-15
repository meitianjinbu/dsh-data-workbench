import {projectDeliveryWork,projectResponsibilityReview} from './delivery-work.mjs'
import {validateProductChangeSet} from './product-change-set.mjs'
import {resolveProductPorts} from './native-port-resolution.mjs'
import {assessDatasetProfile} from './contract-profile.mjs'
import {compileContractQuality,validateContractQualityEvidence} from './contract-execution.mjs'
import {compareAgreementConsumption,validateConsumptionImpact} from './consumption-verification.mjs'
import {deriveDraftPackages,isV11Component} from './delivery-derivation.mjs'
import {validateDomainArtifact,resolveAgreementReferences} from './domain-artifacts.mjs'
import {resolveSupportingReferences} from './supporting-references.mjs'
import {validateNativeContracts,nativeDocumentHash,deriveNativeDelivery,prepareNativeRevision} from './native-contracts.mjs'
import {validateFormalAgreement,deriveDevelopmentInput} from './formal-delivery.mjs'
import {affectedComponents,unreadyDependencies} from './component-impact.mjs'
import {checkEvidenceObligations} from './obligation-check.mjs'
import {checkCounterevidenceReview} from './counterevidence-review.mjs'
import { mayTransition } from './domain.mjs'
/** Local relational storage for requirement commands. Not a production auth gateway. */
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, openSync, closeSync } from 'node:fs'
import { dirname } from 'node:path'
import { createDemandStore, DemandCommandError } from './commands.mjs'
import { bindQuestion, answerQuestion } from './collaboration-policy.mjs'
import { verifyCandidate } from './evidence-verification.mjs'
import { createHash, randomUUID } from 'node:crypto'

const schema = `
CREATE TABLE demand (
  tenant_id TEXT NOT NULL, demand_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  document TEXT NOT NULL CHECK(json_valid(document)),
  PRIMARY KEY(tenant_id, demand_id),
  CHECK(json_extract(document, '$.tenantId') IS tenant_id),
  CHECK(json_extract(document, '$.demandId') IS demand_id),
  CHECK(json_extract(document, '$.revision') IS revision)
) STRICT;
CREATE TABLE outbox_event (
  event_id TEXT PRIMARY KEY NOT NULL, tenant_id TEXT NOT NULL, demand_id TEXT NOT NULL,
  aggregate_revision INTEGER NOT NULL CHECK(aggregate_revision > 0),
  document TEXT NOT NULL CHECK(json_valid(document)),
  UNIQUE(tenant_id, demand_id, aggregate_revision),
  FOREIGN KEY(tenant_id, demand_id) REFERENCES demand(tenant_id, demand_id)
) STRICT;
CREATE TABLE command_receipt (
  tenant_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, demand_id TEXT NOT NULL,
  actor_id TEXT NOT NULL, fingerprint TEXT NOT NULL, response TEXT NOT NULL CHECK(json_valid(response)),
  PRIMARY KEY(tenant_id, idempotency_key),
  FOREIGN KEY(tenant_id, demand_id) REFERENCES demand(tenant_id, demand_id)
) STRICT;
PRAGMA user_version = 1;
`

const migration2 = `
CREATE TABLE initial_intake (
  tenant_id TEXT NOT NULL, demand_id TEXT NOT NULL,
  content TEXT NOT NULL CHECK(json_valid(content)),
  PRIMARY KEY(tenant_id,demand_id),
  FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id),
  CHECK(json_type(content) IS 'object'),
  CHECK(json_type(content,'$.message') IS 'text' AND length(trim(json_extract(content,'$.message'))) > 0),
  CHECK(json_type(content,'$.sourceRefs') IS 'array'),
  CHECK(json_type(content,'$.attachments') IS 'array')
) STRICT;
CREATE TRIGGER initial_intake_no_update BEFORE UPDATE ON initial_intake
BEGIN SELECT RAISE(ABORT,'immutable initial intake'); END;
CREATE TRIGGER initial_intake_no_delete BEFORE DELETE ON initial_intake
BEGIN SELECT RAISE(ABORT,'immutable initial intake'); END;
CREATE TRIGGER initial_intake_no_replace BEFORE INSERT ON initial_intake
WHEN EXISTS (SELECT 1 FROM initial_intake WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id)
BEGIN SELECT RAISE(ABORT,'immutable initial intake'); END;
PRAGMA user_version = 2;
`;

const migration3 = `
CREATE TABLE review_snapshot (
 tenant_id TEXT NOT NULL, demand_id TEXT NOT NULL, analysis_id TEXT NOT NULL, content TEXT NOT NULL CHECK(json_valid(content)),
 PRIMARY KEY(tenant_id,demand_id,analysis_id), FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id)
) STRICT;
CREATE TABLE review_request (
 tenant_id TEXT NOT NULL, request_id TEXT NOT NULL, demand_id TEXT NOT NULL, document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,request_id), FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id)
) STRICT;
CREATE TRIGGER review_snapshot_no_update BEFORE UPDATE ON review_snapshot BEGIN SELECT RAISE(ABORT,'immutable review'); END;
CREATE TRIGGER review_snapshot_no_delete BEFORE DELETE ON review_snapshot BEGIN SELECT RAISE(ABORT,'immutable review'); END;
PRAGMA user_version=3;
`;
const migration4 = `
CREATE TABLE intent_revision (
 tenant_id TEXT NOT NULL, demand_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 content TEXT NOT NULL CHECK(json_valid(content)), content_hash TEXT NOT NULL,
 PRIMARY KEY(tenant_id,demand_id,revision), FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id)
) STRICT;
CREATE TRIGGER intent_no_update BEFORE UPDATE ON intent_revision BEGIN SELECT RAISE(ABORT,'immutable intent'); END;
CREATE TRIGGER intent_no_delete BEFORE DELETE ON intent_revision BEGIN SELECT RAISE(ABORT,'immutable intent'); END;
CREATE TRIGGER intent_no_replace BEFORE INSERT ON intent_revision WHEN EXISTS(SELECT 1 FROM intent_revision WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND revision=NEW.revision) BEGIN SELECT RAISE(ABORT,'immutable intent'); END;
PRAGMA user_version=4;
`;
const migration5 = `
CREATE TABLE issue_draft (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,issue_id TEXT NOT NULL,intent_revision INTEGER NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,issue_id),
 FOREIGN KEY(tenant_id,demand_id,intent_revision) REFERENCES intent_revision(tenant_id,demand_id,revision)
) STRICT;
PRAGMA user_version=5;
`;
const migration6 = `
CREATE TABLE issue_evidence (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,issue_id TEXT NOT NULL,evidence_id TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,evidence_id),
 FOREIGN KEY(tenant_id,demand_id,issue_id) REFERENCES issue_draft(tenant_id,demand_id,issue_id)
) STRICT;
CREATE TRIGGER evidence_no_update BEFORE UPDATE ON issue_evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER evidence_no_delete BEFORE DELETE ON issue_evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
CREATE TRIGGER evidence_no_replace BEFORE INSERT ON issue_evidence WHEN EXISTS(SELECT 1 FROM issue_evidence WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND evidence_id=NEW.evidence_id) BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
PRAGMA user_version=6;
`;
const migration7 = `
CREATE TABLE demand_session (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,session_id TEXT NOT NULL,actor_id TEXT NOT NULL,
 project_id TEXT NOT NULL, PRIMARY KEY(tenant_id,demand_id), UNIQUE(session_id),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id)
) STRICT;
PRAGMA user_version=7;
`;
const migration8 = `
CREATE TABLE resume_receipt (
 event_id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL,
 FOREIGN KEY(event_id) REFERENCES outbox_event(event_id),
 FOREIGN KEY(session_id) REFERENCES demand_session(session_id)
) STRICT;
PRAGMA user_version=8;
`;
const migration9 = `
CREATE TABLE issue_review_decision (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,issue_id TEXT NOT NULL,decision_id TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,decision_id),
 FOREIGN KEY(tenant_id,demand_id,issue_id) REFERENCES issue_draft(tenant_id,demand_id,issue_id)
) STRICT;
CREATE TRIGGER issue_review_no_update BEFORE UPDATE ON issue_review_decision BEGIN SELECT RAISE(ABORT,'immutable review decision'); END;
CREATE TRIGGER issue_review_no_delete BEFORE DELETE ON issue_review_decision BEGIN SELECT RAISE(ABORT,'immutable review decision'); END;
CREATE TRIGGER issue_review_no_replace BEFORE INSERT ON issue_review_decision WHEN EXISTS(SELECT 1 FROM issue_review_decision WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND decision_id=NEW.decision_id) BEGIN SELECT RAISE(ABORT,'immutable review decision'); END;
PRAGMA user_version=9;
`;
const migration10 = `
CREATE TABLE issue_obligation_set (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,issue_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,issue_id,revision),
 FOREIGN KEY(tenant_id,demand_id,issue_id) REFERENCES issue_draft(tenant_id,demand_id,issue_id)
) STRICT;
CREATE TRIGGER obligation_no_update BEFORE UPDATE ON issue_obligation_set BEGIN SELECT RAISE(ABORT,'immutable obligations'); END;
CREATE TRIGGER obligation_no_delete BEFORE DELETE ON issue_obligation_set BEGIN SELECT RAISE(ABORT,'immutable obligations'); END;
CREATE TRIGGER obligation_no_replace BEFORE INSERT ON issue_obligation_set WHEN EXISTS(SELECT 1 FROM issue_obligation_set WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND issue_id=NEW.issue_id AND revision=NEW.revision) BEGIN SELECT RAISE(ABORT,'immutable obligations'); END;
PRAGMA user_version=10;
`;
const migration11 = `
CREATE TABLE agreement_draft_revision (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),
 document TEXT NOT NULL CHECK(json_valid(document)),content_hash TEXT NOT NULL,
 PRIMARY KEY(tenant_id,demand_id,revision),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id)
) STRICT;
CREATE TRIGGER agreement_draft_no_update BEFORE UPDATE ON agreement_draft_revision BEGIN SELECT RAISE(ABORT,'immutable agreement draft'); END;
CREATE TRIGGER agreement_draft_no_delete BEFORE DELETE ON agreement_draft_revision BEGIN SELECT RAISE(ABORT,'immutable agreement draft'); END;
CREATE TRIGGER agreement_draft_no_replace BEFORE INSERT ON agreement_draft_revision WHEN EXISTS(SELECT 1 FROM agreement_draft_revision WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND revision=NEW.revision) BEGIN SELECT RAISE(ABORT,'immutable agreement draft'); END;
PRAGMA user_version=11;
`;
const migration12 = `
CREATE TABLE agreement_baseline (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,revision INTEGER NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),content_hash TEXT NOT NULL,
 PRIMARY KEY(tenant_id,demand_id),
 FOREIGN KEY(tenant_id,demand_id,revision) REFERENCES agreement_draft_revision(tenant_id,demand_id,revision)
) STRICT;
CREATE TRIGGER agreement_baseline_no_update BEFORE UPDATE ON agreement_baseline BEGIN SELECT RAISE(ABORT,'immutable baseline'); END;
CREATE TRIGGER agreement_baseline_no_delete BEFORE DELETE ON agreement_baseline BEGIN SELECT RAISE(ABORT,'immutable baseline'); END;
CREATE TRIGGER agreement_baseline_no_replace BEFORE INSERT ON agreement_baseline WHEN EXISTS(SELECT 1 FROM agreement_baseline WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id) BEGIN SELECT RAISE(ABORT,'immutable baseline'); END;
PRAGMA user_version=12;
`;
const migration13 = `
CREATE TABLE component_handoff (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,component_id TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,component_id),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES agreement_baseline(tenant_id,demand_id)
) STRICT;
CREATE TRIGGER component_handoff_no_update BEFORE UPDATE ON component_handoff BEGIN SELECT RAISE(ABORT,'immutable handoff'); END;
CREATE TRIGGER component_handoff_no_delete BEFORE DELETE ON component_handoff BEGIN SELECT RAISE(ABORT,'immutable handoff'); END;
CREATE TRIGGER component_handoff_no_replace BEFORE INSERT ON component_handoff WHEN EXISTS(SELECT 1 FROM component_handoff WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND component_id=NEW.component_id) BEGIN SELECT RAISE(ABORT,'immutable handoff'); END;
PRAGMA user_version=13;
`;
const migration14 = `
CREATE TABLE consumption_verification (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,revision),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES agreement_baseline(tenant_id,demand_id)
) STRICT;
CREATE TRIGGER consumption_verification_no_update BEFORE UPDATE ON consumption_verification BEGIN SELECT RAISE(ABORT,'immutable verification'); END;
CREATE TRIGGER consumption_verification_no_delete BEFORE DELETE ON consumption_verification BEGIN SELECT RAISE(ABORT,'immutable verification'); END;
CREATE TRIGGER consumption_verification_no_replace BEFORE INSERT ON consumption_verification WHEN EXISTS(SELECT 1 FROM consumption_verification WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND revision=NEW.revision) BEGIN SELECT RAISE(ABORT,'immutable verification'); END;
PRAGMA user_version=14;
`;
const migration15 = `
CREATE TABLE component_invalidation (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,verification_revision INTEGER NOT NULL,component_id TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,verification_revision,component_id),
 FOREIGN KEY(tenant_id,demand_id,verification_revision) REFERENCES consumption_verification(tenant_id,demand_id,revision),
 FOREIGN KEY(tenant_id,demand_id,component_id) REFERENCES component_handoff(tenant_id,demand_id,component_id)
) STRICT;
CREATE TRIGGER component_invalidation_no_update BEFORE UPDATE ON component_invalidation BEGIN SELECT RAISE(ABORT,'immutable invalidation'); END;
CREATE TRIGGER component_invalidation_no_delete BEFORE DELETE ON component_invalidation BEGIN SELECT RAISE(ABORT,'immutable invalidation'); END;
CREATE TRIGGER component_invalidation_no_replace BEFORE INSERT ON component_invalidation WHEN EXISTS(SELECT 1 FROM component_invalidation WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND verification_revision=NEW.verification_revision AND component_id=NEW.component_id) BEGIN SELECT RAISE(ABORT,'immutable invalidation'); END;
PRAGMA user_version=15;
`;
const migration16 = `
CREATE TABLE component_rehandoff (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,component_id TEXT NOT NULL,verification_revision INTEGER NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,component_id,verification_revision),
 FOREIGN KEY(tenant_id,demand_id,verification_revision,component_id) REFERENCES component_invalidation(tenant_id,demand_id,verification_revision,component_id)
) STRICT;
CREATE TRIGGER component_rehandoff_no_update BEFORE UPDATE ON component_rehandoff BEGIN SELECT RAISE(ABORT,'immutable repair'); END;
CREATE TRIGGER component_rehandoff_no_delete BEFORE DELETE ON component_rehandoff BEGIN SELECT RAISE(ABORT,'immutable repair'); END;
CREATE TRIGGER component_rehandoff_no_replace BEFORE INSERT ON component_rehandoff WHEN EXISTS(SELECT 1 FROM component_rehandoff WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND component_id=NEW.component_id AND verification_revision=NEW.verification_revision) BEGIN SELECT RAISE(ABORT,'immutable repair'); END;
PRAGMA user_version=16;
`;
const migration17 = `
CREATE TABLE demand_fulfillment (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,verification_revision INTEGER NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id),
 FOREIGN KEY(tenant_id,demand_id,verification_revision) REFERENCES consumption_verification(tenant_id,demand_id,revision)
) STRICT;
CREATE TRIGGER demand_fulfillment_no_update BEFORE UPDATE ON demand_fulfillment BEGIN SELECT RAISE(ABORT,'immutable fulfillment'); END;
CREATE TRIGGER demand_fulfillment_no_delete BEFORE DELETE ON demand_fulfillment BEGIN SELECT RAISE(ABORT,'immutable fulfillment'); END;
CREATE TRIGGER demand_fulfillment_no_replace BEFORE INSERT ON demand_fulfillment WHEN EXISTS(SELECT 1 FROM demand_fulfillment WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id) BEGIN SELECT RAISE(ABORT,'immutable fulfillment'); END;
PRAGMA user_version=17;
`;
const migration18 = `
CREATE TABLE domain_artifact_revision (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,kind TEXT NOT NULL,artifact_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),document TEXT NOT NULL CHECK(json_valid(document)),content_hash TEXT NOT NULL,
 PRIMARY KEY(tenant_id,demand_id,kind,artifact_id,revision),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id),
 CHECK(json_extract(document,'$.tenantId') IS tenant_id),
 CHECK(json_extract(document,'$.demandId') IS demand_id),
 CHECK(json_extract(document,'$.id') IS artifact_id),
 CHECK(json_extract(document,'$.revision') IS revision)
) STRICT;
CREATE TRIGGER domain_artifact_no_update BEFORE UPDATE ON domain_artifact_revision BEGIN SELECT RAISE(ABORT,'immutable artifact'); END;
CREATE TRIGGER domain_artifact_no_delete BEFORE DELETE ON domain_artifact_revision BEGIN SELECT RAISE(ABORT,'immutable artifact'); END;
CREATE TRIGGER domain_artifact_no_replace BEFORE INSERT ON domain_artifact_revision WHEN EXISTS(SELECT 1 FROM domain_artifact_revision WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND kind=NEW.kind AND artifact_id=NEW.artifact_id AND revision=NEW.revision) BEGIN SELECT RAISE(ABORT,'immutable artifact'); END;
PRAGMA user_version=18;
`;
const migration19 = `
CREATE TABLE native_revision (
 tenant_id TEXT NOT NULL, domain_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('DataProduct','DataContract')),
 native_id TEXT NOT NULL, version TEXT NOT NULL, content_hash TEXT NOT NULL CHECK(length(content_hash)=64),
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,kind,native_id,version),
 CHECK(json_extract(document,'$.kind') IS kind),
 CHECK(json_extract(document,'$.id') IS native_id),
 CHECK(json_extract(document,'$.version') IS version),
 CHECK(json_type(document,'$.tenant') IS NULL OR json_extract(document,'$.tenant') IS tenant_id),
 CHECK(json_type(document,'$.domain') IS NULL OR json_extract(document,'$.domain') IS domain_id)
) STRICT;
CREATE TRIGGER native_revision_no_update BEFORE UPDATE ON native_revision BEGIN SELECT RAISE(ABORT,'immutable native revision'); END;
CREATE TRIGGER native_revision_no_delete BEFORE DELETE ON native_revision BEGIN SELECT RAISE(ABORT,'immutable native revision'); END;
CREATE TRIGGER native_revision_no_replace BEFORE INSERT ON native_revision WHEN EXISTS(SELECT 1 FROM native_revision WHERE tenant_id=NEW.tenant_id AND kind=NEW.kind AND native_id=NEW.native_id AND version=NEW.version) BEGIN SELECT RAISE(ABORT,'immutable native revision'); END;
PRAGMA user_version=19;
`;
const migration20 = `
CREATE TABLE native_release (
 tenant_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'DataProduct' CHECK(kind='DataProduct'),
 native_id TEXT NOT NULL, version TEXT NOT NULL, document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,native_id,version),
 FOREIGN KEY(tenant_id,kind,native_id,version) REFERENCES native_revision(tenant_id,kind,native_id,version),
 CHECK(json_extract(document,'$.productRef.id') IS native_id),
 CHECK(json_extract(document,'$.productRef.version') IS version),
 CHECK(json_extract(document,'$.status') IS 'PUBLISHED')
) STRICT;
CREATE TRIGGER native_release_no_update BEFORE UPDATE ON native_release BEGIN SELECT RAISE(ABORT,'immutable native release'); END;
CREATE TRIGGER native_release_no_delete BEFORE DELETE ON native_release BEGIN SELECT RAISE(ABORT,'immutable native release'); END;
CREATE TRIGGER native_release_no_replace BEFORE INSERT ON native_release WHEN EXISTS(SELECT 1 FROM native_release WHERE tenant_id=NEW.tenant_id AND native_id=NEW.native_id AND version=NEW.version) BEGIN SELECT RAISE(ABORT,'immutable native release'); END;
PRAGMA user_version=20;
`;
const migration21 = `
CREATE TABLE native_change_reservation (
 tenant_id TEXT NOT NULL, native_id TEXT NOT NULL, demand_id TEXT NOT NULL,
 version TEXT NOT NULL, document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,native_id),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id),
 CHECK(json_extract(document,'$.productRef.id') IS native_id),
 CHECK(json_extract(document,'$.productRef.version') IS version)
) STRICT;
CREATE TRIGGER native_change_reservation_no_update BEFORE UPDATE ON native_change_reservation BEGIN SELECT RAISE(ABORT,'immutable reservation'); END;
CREATE TRIGGER native_change_reservation_no_delete BEFORE DELETE ON native_change_reservation BEGIN SELECT RAISE(ABORT,'immutable reservation'); END;
CREATE TRIGGER native_change_reservation_no_replace BEFORE INSERT ON native_change_reservation WHEN EXISTS(SELECT 1 FROM native_change_reservation WHERE tenant_id=NEW.tenant_id AND native_id=NEW.native_id) BEGIN SELECT RAISE(ABORT,'immutable reservation'); END;
PRAGMA user_version=21;
`;
const migration22 = `
CREATE TABLE native_change_completion (
 tenant_id TEXT NOT NULL,native_id TEXT NOT NULL,document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,native_id),
 FOREIGN KEY(tenant_id,native_id) REFERENCES native_change_reservation(tenant_id,native_id),
 CHECK(json_extract(document,'$.productRef.id') IS native_id)
) STRICT;
CREATE TRIGGER native_change_completion_no_update BEFORE UPDATE ON native_change_completion BEGIN SELECT RAISE(ABORT,'immutable completion'); END;
CREATE TRIGGER native_change_completion_no_delete BEFORE DELETE ON native_change_completion BEGIN SELECT RAISE(ABORT,'immutable completion'); END;
CREATE TRIGGER native_change_completion_no_replace BEFORE INSERT ON native_change_completion WHEN EXISTS(SELECT 1 FROM native_change_completion WHERE tenant_id=NEW.tenant_id AND native_id=NEW.native_id) BEGIN SELECT RAISE(ABORT,'immutable completion'); END;
PRAGMA user_version=22;
`;
const migration23 = `
CREATE TABLE native_change_reservation_next (
 tenant_id TEXT NOT NULL,native_id TEXT NOT NULL,demand_id TEXT NOT NULL,version TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),generation INTEGER NOT NULL CHECK(generation>0),
 PRIMARY KEY(tenant_id,native_id,generation),UNIQUE(tenant_id,native_id,demand_id),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id),
 CHECK(json_extract(document,'$.productRef.id') IS native_id),
 CHECK(json_extract(document,'$.productRef.version') IS version)
) STRICT;
INSERT INTO native_change_reservation_next SELECT tenant_id,native_id,demand_id,version,document,1 FROM native_change_reservation;
CREATE TABLE native_change_completion_next (
 tenant_id TEXT NOT NULL,native_id TEXT NOT NULL,generation INTEGER NOT NULL,document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,native_id,generation),
 FOREIGN KEY(tenant_id,native_id,generation) REFERENCES native_change_reservation_next(tenant_id,native_id,generation),
 CHECK(json_extract(document,'$.productRef.id') IS native_id)
) STRICT;
INSERT INTO native_change_completion_next SELECT tenant_id,native_id,1,document FROM native_change_completion;
DROP TABLE native_change_completion;
DROP TABLE native_change_reservation;
ALTER TABLE native_change_reservation_next RENAME TO native_change_reservation;
ALTER TABLE native_change_completion_next RENAME TO native_change_completion;
CREATE TRIGGER native_change_reservation_no_update BEFORE UPDATE ON native_change_reservation BEGIN SELECT RAISE(ABORT,'immutable reservation'); END;
CREATE TRIGGER native_change_reservation_no_delete BEFORE DELETE ON native_change_reservation BEGIN SELECT RAISE(ABORT,'immutable reservation'); END;
CREATE TRIGGER native_change_reservation_no_replace BEFORE INSERT ON native_change_reservation WHEN EXISTS(SELECT 1 FROM native_change_reservation WHERE tenant_id=NEW.tenant_id AND native_id=NEW.native_id AND (generation=NEW.generation OR demand_id=NEW.demand_id)) BEGIN SELECT RAISE(ABORT,'immutable reservation'); END;
CREATE TRIGGER native_change_reservation_exclusive BEFORE INSERT ON native_change_reservation WHEN EXISTS(SELECT 1 FROM native_change_reservation r WHERE r.tenant_id=NEW.tenant_id AND r.native_id=NEW.native_id AND NOT EXISTS(SELECT 1 FROM native_change_completion c WHERE c.tenant_id=r.tenant_id AND c.native_id=r.native_id AND c.generation=r.generation)) BEGIN SELECT RAISE(ABORT,'active reservation'); END;
CREATE TRIGGER native_change_completion_no_update BEFORE UPDATE ON native_change_completion BEGIN SELECT RAISE(ABORT,'immutable completion'); END;
CREATE TRIGGER native_change_completion_no_delete BEFORE DELETE ON native_change_completion BEGIN SELECT RAISE(ABORT,'immutable completion'); END;
CREATE TRIGGER native_change_completion_no_replace BEFORE INSERT ON native_change_completion WHEN EXISTS(SELECT 1 FROM native_change_completion WHERE tenant_id=NEW.tenant_id AND native_id=NEW.native_id AND generation=NEW.generation) BEGIN SELECT RAISE(ABORT,'immutable completion'); END;
PRAGMA user_version=23;
`;
const migration24 = `
CREATE TABLE native_quality_evidence (
 sequence INTEGER PRIMARY KEY AUTOINCREMENT,tenant_id TEXT NOT NULL,subject_hash TEXT NOT NULL,
 batch_hash TEXT NOT NULL,document TEXT NOT NULL CHECK(json_valid(document)),
 CHECK(json_extract(document,'$.tenantId') IS tenant_id),
 CHECK(json_extract(document,'$.subjectHash') IS subject_hash),
 CHECK(json_extract(document,'$.batchHash') IS batch_hash)
) STRICT;
CREATE INDEX native_quality_evidence_subject ON native_quality_evidence(tenant_id,subject_hash,sequence);
CREATE INDEX native_quality_evidence_hash ON native_quality_evidence(tenant_id,batch_hash);
CREATE TRIGGER native_quality_evidence_no_update BEFORE UPDATE ON native_quality_evidence BEGIN SELECT RAISE(ABORT,'immutable quality evidence'); END;
CREATE TRIGGER native_quality_evidence_no_delete BEFORE DELETE ON native_quality_evidence BEGIN SELECT RAISE(ABORT,'immutable quality evidence'); END;
CREATE TRIGGER native_quality_evidence_no_replace BEFORE INSERT ON native_quality_evidence WHEN EXISTS(SELECT 1 FROM native_quality_evidence WHERE sequence=NEW.sequence) BEGIN SELECT RAISE(ABORT,'immutable quality evidence'); END;
PRAGMA user_version=24;
`;
const migration25 = `
CREATE TABLE native_proposal (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,proposal_id TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,proposal_id),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id)
) STRICT;
CREATE TABLE native_proposal_decision (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,proposal_id TEXT NOT NULL,stage TEXT NOT NULL CHECK(stage IN ('BP_REVIEW','OWNER_APPROVAL')),
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,proposal_id,stage),
 FOREIGN KEY(tenant_id,demand_id,proposal_id) REFERENCES native_proposal(tenant_id,demand_id,proposal_id)
) STRICT;
CREATE TRIGGER native_proposal_no_update BEFORE UPDATE ON native_proposal BEGIN SELECT RAISE(ABORT,'immutable proposal'); END;
CREATE TRIGGER native_proposal_no_delete BEFORE DELETE ON native_proposal BEGIN SELECT RAISE(ABORT,'immutable proposal'); END;
CREATE TRIGGER native_proposal_no_replace BEFORE INSERT ON native_proposal WHEN EXISTS(SELECT 1 FROM native_proposal WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND proposal_id=NEW.proposal_id) BEGIN SELECT RAISE(ABORT,'immutable proposal'); END;
CREATE TRIGGER native_proposal_decision_no_update BEFORE UPDATE ON native_proposal_decision BEGIN SELECT RAISE(ABORT,'immutable proposal decision'); END;
CREATE TRIGGER native_proposal_decision_no_delete BEFORE DELETE ON native_proposal_decision BEGIN SELECT RAISE(ABORT,'immutable proposal decision'); END;
CREATE TRIGGER native_proposal_decision_no_replace BEFORE INSERT ON native_proposal_decision WHEN EXISTS(SELECT 1 FROM native_proposal_decision WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND proposal_id=NEW.proposal_id AND stage=NEW.stage) BEGIN SELECT RAISE(ABORT,'immutable proposal decision'); END;
PRAGMA user_version=25;
`;
const migration26 = `
CREATE TABLE responsibility_review (
 tenant_id TEXT NOT NULL,demand_id TEXT NOT NULL,component_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),event_ref TEXT NOT NULL,
 document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(tenant_id,demand_id,component_id,revision),
 UNIQUE(tenant_id,demand_id,component_id,event_ref),
 FOREIGN KEY(tenant_id,demand_id) REFERENCES demand(tenant_id,demand_id)
) STRICT;
CREATE TRIGGER responsibility_review_no_update BEFORE UPDATE ON responsibility_review BEGIN SELECT RAISE(ABORT,'immutable responsibility review'); END;
CREATE TRIGGER responsibility_review_no_delete BEFORE DELETE ON responsibility_review BEGIN SELECT RAISE(ABORT,'immutable responsibility review'); END;
CREATE TRIGGER responsibility_review_no_replace BEFORE INSERT ON responsibility_review WHEN EXISTS(SELECT 1 FROM responsibility_review WHERE tenant_id=NEW.tenant_id AND demand_id=NEW.demand_id AND component_id=NEW.component_id AND (revision=NEW.revision OR event_ref=NEW.event_ref)) BEGIN SELECT RAISE(ABORT,'immutable responsibility review'); END;
PRAGMA user_version=26;
`;
/** File path supplied by trusted host configuration, never by a model. */
export function createSqliteDemandStore(path = './data/requirements.db') {
  if (typeof path !== 'string' || !path.trim()) throw new TypeError('database path required')
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    try { closeSync(openSync(path, 'wx', 0o600)) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
  }
  const db = new DatabaseSync(path)
  let closed = false
  let poisoned = false
  const ensure = () => {
    if (closed || poisoned) throw new Error('SQLite demand store unavailable')
  }
  function transaction(fn) {
    ensure()
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      if (db.isTransaction) {
        try { db.exec('ROLLBACK') }
        catch (rollbackError) {
          poisoned = true
          throw new AggregateError([error, rollbackError], 'SQLite transaction state unknown')
        }
      }
      throw error
    }
  }
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    db.exec('PRAGMA journal_mode = WAL;')
    transaction(() => {
      const version = db.prepare('PRAGMA user_version').get().user_version
      if (version === 0) db.exec(schema)
      else if (version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6 && version !== 7 && version !== 8 && version !== 9 && version !== 10 && version !== 11 && version !== 12 && version !== 13 && version !== 14 && version !== 15 && version !== 16 && version !== 17 && version !== 18 && version !== 19 && version !== 20 && version !== 21 && version !== 22 && version !== 23 && version !== 24 && version !== 25 && version !== 26) throw new Error('Unsupported requirement database schema: ' + version)
      if (version < 2) db.exec(migration2)
      if (version < 3) db.exec(migration3)
      if (version < 4) db.exec(migration4)
      if (version < 5) db.exec(migration5)
      if (version < 6) db.exec(migration6)
      if (version < 7) db.exec(migration7)
      if (version < 8) db.exec(migration8)
      if (version < 9) db.exec(migration9)
      if (version < 10) db.exec(migration10)
      if (version < 11) db.exec(migration11)
      if (version < 12) db.exec(migration12)
      if (version < 13) db.exec(migration13)
      if (version < 14) db.exec(migration14)
      if (version < 15) db.exec(migration15)
      if (version < 16) db.exec(migration16)
      if (version < 17) db.exec(migration17)
      if (version < 18) db.exec(migration18)
      if (version < 19) db.exec(migration19)
      if (version < 20) db.exec(migration20)
      if (version < 21) db.exec(migration21)
      if (version < 22) db.exec(migration22)
      if (version < 23) db.exec(migration23)
      if (version < 24) db.exec(migration24)
      if (version < 25) db.exec(migration25)
      if (version < 26) db.exec(migration26)
    })
    const getDemand = db.prepare('SELECT document FROM demand WHERE tenant_id = ? AND demand_id = ?')
    const insertDemand = db.prepare('INSERT INTO demand(tenant_id,demand_id,revision,document) VALUES(?,?,?,?)')
    const updateDemand = db.prepare('UPDATE demand SET revision=?, document=? WHERE tenant_id=? AND demand_id=? AND revision=?')
    const getReceipt = db.prepare('SELECT actor_id, fingerprint, response FROM command_receipt WHERE tenant_id=? AND idempotency_key=?')
    const saveReceipt = db.prepare('INSERT INTO command_receipt(tenant_id,idempotency_key,demand_id,actor_id,fingerprint,response) VALUES(?,?,?,?,?,?)')
    const appendEvent = db.prepare('INSERT INTO outbox_event(event_id,tenant_id,demand_id,aggregate_revision,document) VALUES(?,?,?,?,?)')
    const getEvents = db.prepare('SELECT document FROM outbox_event WHERE tenant_id=? AND demand_id=? ORDER BY aggregate_revision')
    const saveIntake = db.prepare('INSERT INTO initial_intake(tenant_id,demand_id,content) VALUES(?,?,?)')
    const getIntake = db.prepare('SELECT content FROM initial_intake WHERE tenant_id=? AND demand_id=?')
    const count = db.prepare('SELECT count(*) AS n FROM outbox_event')
    const storage = {
      transaction,
      getDemand(tenant, id) { ensure(); const row = getDemand.get(tenant,id); return row ? JSON.parse(row.document) : undefined },
      saveDemand(demand) {
        const {tenantId, demandId, revision} = demand
        const doc = JSON.stringify(demand)
        if (revision === 1) insertDemand.run(tenantId,demandId,revision,doc)
        else if (updateDemand.run(revision,doc,tenantId,demandId,revision-1).changes !== 1) throw new Error('SQLite revision conflict')
      },
      getReceipt(tenant,key) {
        const row = getReceipt.get(tenant,key)
        return row ? { actorId: row.actor_id, fingerprint: row.fingerprint, response: JSON.parse(row.response) } : undefined
      },
      saveReceipt(tenant,key,receipt) {
        saveReceipt.run(tenant,key,receipt.response.demand.demandId,receipt.actorId,receipt.fingerprint,JSON.stringify(receipt.response))
      },
      appendEvent(event) {
        appendEvent.run(event.eventId,event.tenantId,event.demandId,event.aggregateRevision,JSON.stringify(event))
      },
      saveInitialIntake(tenant,id,intake) { saveIntake.run(tenant,id,JSON.stringify(intake)) },
      getInitialIntake(tenant,id) { ensure(); const row = getIntake.get(tenant,id); return row ? JSON.parse(row.content) : null },
      getEvents(tenant,id) { ensure(); return getEvents.all(tenant,id).map(row => JSON.parse(row.document)) },
      eventCount() { ensure(); return count.get().n },
    }
    const domain=createDemandStore(storage)
    const fail=code=>{throw new DemandCommandError(code)}
    const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
    const text=x=>typeof x==='string'&&x.trim().length>0
    const receipt=(p,r,kind,demandId,execute)=>{
      if(!text(r.commandId)||!text(r.idempotencyKey))fail('INVALID_INPUT')
      const fingerprint=hash([kind,p.actorId,r])
      const old=storage.getReceipt(p.tenantId,r.idempotencyKey)
      if(old){if(old.actorId!==p.actorId)fail('FORBIDDEN');if(old.fingerprint!==fingerprint)fail('IDEMPOTENCY_CONFLICT');return old.response}
      const response=execute()
      saveReceipt.run(p.tenantId,r.idempotencyKey,demandId,p.actorId,fingerprint,JSON.stringify(response))
      return response
    }
    const readRequest=(p,id)=>{
      const row=db.prepare('SELECT document FROM review_request WHERE tenant_id=? AND request_id=?').get(p.tenantId,id)
      if(!row)fail('NOT_FOUND')
      const q=JSON.parse(row.document)
      domain.get(p,q.demandId)
      if(q.targetActorId!==p.actorId||!p.roles.includes(q.targetRole))fail('FORBIDDEN')
      return q
    }
    const latestResponsibility=(d,componentId)=>{
      const row=db.prepare('SELECT document FROM responsibility_review WHERE tenant_id=? AND demand_id=? AND component_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,d.demandId,componentId)
      return row?JSON.parse(row.document):null
    }
    const responsibilitySubject=(p,d,r,resolve)=>{
      if(!p.roles?.includes('DATA_OWNER')||!p.projectIds?.includes(d.projectId))fail('FORBIDDEN')
      if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
      if(!['HANDED_OFF','FULFILLED','CLOSED'].includes(d.status))fail('INVALID_TRANSITION')
      if(!['KEEP','TRANSFER','REVIEW_REQUIRED'].includes(r.decision)||!text(r.reason)||r.reason.length>2048||!text(r.eventRef)||r.eventRef.length>1024)fail('INVALID_INPUT')
      if(r.decision==='TRANSFER'?!text(r.newOwnerRef):r.newOwnerRef!==undefined)fail('INVALID_INPUT')
      const row=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId)
      if(!row||row.content_hash!==r.agreementHash)fail('STALE_CONFIRMATION')
      const component=JSON.parse(row.document).components.find(c=>c.id===r.componentId)
      if(!component)fail('NOT_FOUND')
      if(component.lifecycle==='ONE_OFF'||component.workScope==='ONE_TIME'||!text(component.ownerRef))fail('INVALID_TRANSITION')
      const previous=latestResponsibility(d,component.id)
      const currentOwnerRef=previous?.ownerRef??component.ownerRef
      const base={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,aggregateRevision:d.revision,agreementHash:r.agreementHash,requesterId:d.requesterId,component,currentOwnerRef,previous,eventRef:r.eventRef,decision:r.decision,reason:r.reason,...(r.decision==='TRANSFER'?{newOwnerRef:r.newOwnerRef}:{})}
      if(typeof resolve!=='function')fail('CAPABILITY_UNAVAILABLE')
      const organization=resolve(structuredClone({principal:p,subject:base}))
      if(organization?.decision!=='ALLOW'||organization.tenantId!==d.tenantId||organization.projectId!==d.projectId||organization.actorId!==p.actorId||organization.ownerRef!==currentOwnerRef||organization.eventRef!==r.eventRef||organization.eventType!=='REQUESTER_DEPARTED'||organization.departedActorId!==d.requesterId||!text(organization.evidenceRef)||!['DIRECT','INDIRECT','NONE_OBSERVED','UNKNOWN'].includes(organization.usage))fail('FORBIDDEN')
      if(['DIRECT','INDIRECT'].includes(organization.usage)&&!text(organization.usageEvidenceRef))fail('FORBIDDEN')
      if(r.decision==='TRANSFER'&&(!Array.isArray(organization.eligibleOwnerRefs)||!organization.eligibleOwnerRefs.includes(r.newOwnerRef)||r.newOwnerRef===currentOwnerRef))fail('FORBIDDEN')
      const subject={...base,organization:{eventType:organization.eventType,evidenceRef:organization.evidenceRef,usage:organization.usage,...(organization.usageEvidenceRef?{usageEvidenceRef:organization.usageEvidenceRef}:{})}}
      return {subject,subjectHash:hash(subject),authorized:false}
    }
    const componentState=(d)=>{
      const initial=db.prepare('SELECT document FROM component_handoff WHERE tenant_id=? AND demand_id=? ORDER BY component_id').all(d.tenantId,d.demandId).map(x=>JSON.parse(x.document))
      return initial.map(h=>{
        const id=h.component.id
        const invalid=db.prepare('SELECT verification_revision,document FROM component_invalidation WHERE tenant_id=? AND demand_id=? AND component_id=? ORDER BY verification_revision DESC LIMIT 1').get(d.tenantId,d.demandId,id)
        const repair=invalid&&db.prepare('SELECT document FROM component_rehandoff WHERE tenant_id=? AND demand_id=? AND component_id=? AND verification_revision=?').get(d.tenantId,d.demandId,id,invalid.verification_revision)
        return {componentId:id,handoff:h,invalidation:invalid?JSON.parse(invalid.document):null,repair:repair?JSON.parse(repair.document):null,status:invalid&&!repair?'INVALIDATED':'HANDED_OFF'}
      })
    }
    const event=(d,type,r,payload)=>{
      const next={...d,revision:d.revision+1}
      storage.saveDemand(next)
      storage.appendEvent({eventId:randomUUID(),tenantId:d.tenantId,demandId:d.demandId,aggregateRevision:next.revision,type,occurredAt:new Date().toISOString(),causationId:r.commandId,payload})
    }
    const latestObligations=(tenant,id,issueId)=>{
      const row=db.prepare('SELECT document FROM issue_obligation_set WHERE tenant_id=? AND demand_id=? AND issue_id=? ORDER BY revision DESC LIMIT 1').get(tenant,id,issueId)
      return row?JSON.parse(row.document):null
    }
    const decisionSubject=(p,id,issueId)=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const row=db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? AND issue_id=?').get(d.tenantId,id,issueId)
        if(!row)fail('NOT_FOUND')
        const issue=JSON.parse(row.document)
        const latest=db.prepare('SELECT max(revision) AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id).n
        if(issue.intentRevision!==latest)fail('STALE_INTENT')
        if(d.status!=='ANALYZING'||issue.status!=='VERIFYING')fail('INVALID_TRANSITION')
        const evidence=db.prepare('SELECT document FROM issue_evidence WHERE tenant_id=? AND demand_id=? AND issue_id=? ORDER BY evidence_id').all(d.tenantId,id,issueId).map(x=>JSON.parse(x.document))
        const requests=db.prepare('SELECT document FROM review_request WHERE tenant_id=? AND demand_id=? ORDER BY request_id').all(d.tenantId,id).map(x=>JSON.parse(x.document)).filter(q=>q.issueIds.includes(issueId))
        const obligationSet=latestObligations(d.tenantId,id,issueId)
        const obligationCheck=obligationSet?checkEvidenceObligations({obligations:obligationSet.obligations,evidence,intentRevision:latest}):null
        const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:id,aggregateRevision:d.revision,issue,evidence,requests,obligationSet,obligationCheck}
        return {subject,subjectHash:hash(subject),authorized:false}
    }
    const reviewedResolution=(p,id,issueId,decisionId)=>{
        const current=decisionSubject(p,id,issueId).subject
        const row=db.prepare('SELECT document FROM issue_review_decision WHERE tenant_id=? AND demand_id=? AND issue_id=? AND decision_id=?').get(current.tenantId,id,issueId,decisionId)
        if(!row)fail('NOT_FOUND')
        const decision=JSON.parse(row.document)
        const blockers=[]
        if(decision.choice!=='ACCEPT')blockers.push('REVIEW_REJECTED')
        const {aggregateRevision:reviewRevision,...reviewed}=decision.subject
        const {aggregateRevision:currentRevision,...actual}=current
        // Permit exactly the review recording event, not unrelated mutations.
        if(currentRevision!==reviewRevision+1||hash(reviewed)!==hash(actual))blockers.push('STALE_CONFIRMATION')
        if(!current.obligationCheck?.allMatched)blockers.push('OBLIGATIONS_UNSATISFIED')
        if(current.requests.some(q=>q.status==='OPEN'))blockers.push('COLLABORATION_PENDING')
        if(current.evidence.some(e=>e.intentRevision===current.issue.intentRevision&&e.outcome==='FAIL')&&!checkCounterevidenceReview({evidence:current.evidence,intentRevision:current.issue.intentRevision,obligations:current.obligationSet?.obligations??[],dispositions:decision.counterevidenceDispositions??[]}).allAddressed)blockers.push('NEGATIVE_EVIDENCE_REVIEW_REQUIRED')
        return {decisionId,issueId,blockers,reviewEligible:blockers.length===0,authorized:false,canResolve:false}
    }
    const artifactRow=(d,ref)=>{
      const row=db.prepare('SELECT document,content_hash FROM domain_artifact_revision WHERE tenant_id=? AND demand_id=? AND kind=? AND artifact_id=? AND revision=?').get(d.tenantId,d.demandId,ref.kind,ref.id,ref.revision)
      if(!row)return null
      const document=JSON.parse(row.document)
      if(nativeDocumentHash(document)!==row.content_hash)fail('ARTIFACT_HASH_MISMATCH')
      const latestRevision=db.prepare('SELECT max(revision) AS n FROM domain_artifact_revision WHERE tenant_id=? AND demand_id=? AND kind=? AND artifact_id=?').get(d.tenantId,d.demandId,ref.kind,ref.id).n
      return {kind:ref.kind,document,contentHash:row.content_hash,latestRevision}
    }
    const baselineSubject=(p,id,revision,authorizeProduct,authorizeChange)=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const row=db.prepare('SELECT document,content_hash,revision FROM agreement_draft_revision WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,id)
        if(!row)fail('NOT_FOUND')
        if(row.revision!==revision)fail('STALE_CONFIRMATION')
        const draft=JSON.parse(row.document)
        const intent=db.prepare('SELECT revision,content_hash FROM intent_revision WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,id)
        const issues=db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? ORDER BY issue_id').all(d.tenantId,id).map(x=>JSON.parse(x.document))
        const requests=db.prepare('SELECT document FROM review_request WHERE tenant_id=? AND demand_id=? ORDER BY request_id').all(d.tenantId,id).map(x=>JSON.parse(x.document))
        const blockers=[]
        if(d.status!=='READY_FOR_REVIEW')blockers.push('INVALID_TRANSITION')
        if(!intent||intent.revision!==draft.intentRevision||intent.content_hash!==draft.intentHash)blockers.push('STALE_INTENT')
        if(issues.some(i=>i.intentRevision!==draft.intentRevision||i.status!=='RESOLVED'||i.authorized!==true||!i.resolution))blockers.push('UNRESOLVED_ISSUES')
        if(requests.some(q=>q.status==='OPEN'))blockers.push('COLLABORATION_PENDING')
        // Structural draft checks are not proof of professional sufficiency.
        blockers.push('FORMAL_SPECIFICATION_VALIDATION_REQUIRED','HUMAN_AUTHORIZATION_REQUIRED')
        let resolvedArtifacts,resolvedSupportingReferences
        if(draft.formalAgreement){
          try{
            resolvedArtifacts=resolveAgreementReferences(draft.formalAgreement,ref=>artifactRow(d,ref))
          }catch{
            blockers.push('ARTIFACT_REFERENCES_UNRESOLVED')
          }
        }
        if(resolvedArtifacts){
          try{
            resolvedSupportingReferences=resolveSupportingReferences({agreement:draft.formalAgreement,artifacts:resolvedArtifacts,intentRevision:draft.intentRevision,read:ref=>{
              const record=ref.kind==='Evidence'
                ?db.prepare('SELECT document FROM issue_evidence WHERE tenant_id=? AND demand_id=? AND evidence_id=?').get(d.tenantId,id,ref.id)
                :db.prepare('SELECT document FROM issue_review_decision WHERE tenant_id=? AND demand_id=? AND decision_id=?').get(d.tenantId,id,ref.id)
              return record?JSON.parse(record.document):null
            }})
          }catch{blockers.push('SUPPORTING_REFERENCES_UNRESOLVED')}
        }
        let resolvedProductChanges
        if(draft.productChangeSet){
          try{resolvedProductChanges=resolveChanges(p,d,draft.productChangeSet,draft.components,authorizeProduct,authorizeChange)}catch{blockers.push('PRODUCT_REFERENCES_UNRESOLVED')}
        }
        const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:id,aggregateRevision:d.revision,draft,contentHash:row.content_hash,issues,requests,...(resolvedProductChanges?{resolvedProductChanges}:{}),...(resolvedArtifacts?{resolvedArtifacts}:{}),...(resolvedSupportingReferences?{resolvedSupportingReferences}:{})}
        return {subject,subjectHash:hash(subject),blockers,authorized:false}
    }
    const nativeOwner=(p,domainId)=>{
      if(!text(p?.tenantId)||!text(p?.actorId)||!text(domainId)||!Array.isArray(p.roles)||!p.roles.includes('DATA_OWNER')||!Array.isArray(p.domainIds)||!p.domainIds.includes(domainId))fail('FORBIDDEN')
    }
    const proposalRead=(p,r,owner=false)=>{
      const d=owner?storage.getDemand(p.tenantId,r.demandId):domain.get(p,r.demandId)
      if(!d)fail('NOT_FOUND')
      if(owner){
        if(!p.roles?.includes('DATA_OWNER')||!p.projectIds?.includes(d.projectId))fail('FORBIDDEN')
      }else if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
      const row=db.prepare('SELECT document FROM native_proposal WHERE tenant_id=? AND demand_id=? AND proposal_id=?').get(d.tenantId,d.demandId,r.proposalId)
      if(!row)fail('NOT_FOUND')
      const proposal=JSON.parse(row.document)
      if(owner)nativeOwner(p,proposal.subject.domainId)
      if(nativeDocumentHash(proposal.subject)!==proposal.subjectHash)fail('NATIVE_HASH_MISMATCH')
      const decision=stage=>{
        const row=db.prepare('SELECT document FROM native_proposal_decision WHERE tenant_id=? AND demand_id=? AND proposal_id=? AND stage=?').get(d.tenantId,d.demandId,r.proposalId,stage)
        return row?JSON.parse(row.document):null
      }
      return {d,proposal,review:decision('BP_REVIEW'),approval:decision('OWNER_APPROVAL')}
    }
    const currentProposal=(d,proposal,r)=>{
      if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
      if(d.status!=='ANALYZING')fail('INVALID_TRANSITION')
      if(proposal.subjectHash!==r.subjectHash)fail('STALE_CONFIRMATION')
      const intent=db.prepare('SELECT revision,content_hash FROM intent_revision WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,d.demandId)
      if(!intent||intent.revision!==proposal.subject.intentRevision||intent.content_hash!==proposal.subject.intentHash)fail('STALE_INTENT')
    }
    const registerNative=(p,result)=>{
      const ref=result.ref
      nativeOwner(p,ref.domainId)
      const existing=db.prepare('SELECT domain_id,content_hash FROM native_revision WHERE tenant_id=? AND kind=? AND native_id=? AND version=?').get(p.tenantId,ref.kind,ref.id,ref.version)
      if(db.prepare('SELECT 1 FROM native_revision WHERE tenant_id=? AND kind=? AND native_id=? AND domain_id<>? LIMIT 1').get(p.tenantId,ref.kind,ref.id,ref.domainId))fail('FORBIDDEN')
      if(existing){
        if(existing.content_hash!==ref.contentHash)fail('NATIVE_VERSION_CONFLICT')
        return readNative(p,ref)
      }
      db.prepare('INSERT INTO native_revision VALUES(?,?,?,?,?,?,?)').run(p.tenantId,ref.domainId,ref.kind,ref.id,ref.version,ref.contentHash,JSON.stringify(result.document))
      return result
    }
    const readNative=(p,ref)=>{
      nativeOwner(p,ref?.domainId)
      if(!['DataProduct','DataContract'].includes(ref.kind)||!text(ref.id)||!text(ref.version)||!text(ref.contentHash))fail('INVALID_INPUT')
      const row=db.prepare('SELECT * FROM native_revision WHERE tenant_id=? AND kind=? AND native_id=? AND version=?').get(p.tenantId,ref.kind,ref.id,ref.version)
      if(!row||row.domain_id!==ref.domainId)fail('NOT_FOUND')
      let result
      try{result=prepareNativeRevision(JSON.parse(row.document),p.tenantId,row.domain_id)}catch{fail('INVALID_NATIVE_DOCUMENT')}
      if(result.ref.contentHash!==row.content_hash||ref.contentHash!==row.content_hash)fail('NATIVE_HASH_MISMATCH')
      return result
    }
    const releaseRecord=(p,ref)=>{
      const product=readNative(p,ref)
      if(product.ref.kind!=='DataProduct')fail('INVALID_INPUT')
      const row=db.prepare('SELECT document FROM native_release WHERE tenant_id=? AND native_id=? AND version=?').get(p.tenantId,ref.id,ref.version)
      return row?JSON.parse(row.document):null
    }
    const releaseSubject=(p,r)=>{
      const product=readNative(p,r?.productRef)
      if(product.ref.kind!=='DataProduct')fail('INVALID_INPUT')
      const read=(id,version)=>{
        const row=db.prepare("SELECT domain_id,content_hash FROM native_revision WHERE tenant_id=? AND kind='DataContract' AND native_id=? AND version=?").get(p.tenantId,id,version)
        if(!row)return null
        return readNative(p,{kind:'DataContract',domainId:row.domain_id,id,version,contentHash:row.content_hash})
      }
      let ports
      try{ports=resolveProductPorts(product,p.tenantId,read)}catch(e){if(e.code==='FORBIDDEN')throw e;fail('NATIVE_PORT_REFERENCE_UNRESOLVED')}
      const profiles=[],blockers=[]
      // First publication profile is deliberately limited to continuous datasets.
      // Other publication types require an explicitly supported policy, not a caller bypass.
      for(const output of ports.outputPorts){
        const declared=product.document.outputPorts.find(x=>x.id===output.portId)
        if(declared.deprecated===true)continue
        if(output.contractRef.domainId!==product.ref.domainId)blockers.push('OUTPUT_DOMAIN_MISMATCH')
        const contract=readNative(p,output.contractRef)
        const profile=assessDatasetProfile({product:product.document,contract:contract.document,portId:output.portId,lifecycle:'CONTINUOUS',stage:'PUBLISH'})
        profiles.push({portId:output.portId,...profile})
        if(!profile.eligible)blockers.push('PROFILE_INCOMPLETE')
      }
      // An upstream candidate is not a released dependency.
      const releases=db.prepare('SELECT document FROM native_release WHERE tenant_id=?').all(p.tenantId).map(x=>JSON.parse(x.document))
      const upstreamReleases=[]
      for(const input of ports.inputPorts){
        if(product.document.inputPorts.find(x=>x.id===input.portId).deprecated===true)continue
        const upstream=releases.filter(x=>x.ports.outputPorts.some(o=>nativeDocumentHash(o.contractRef)===nativeDocumentHash(input.contractRef))&&x.profiles.some(q=>q.eligible&&x.ports.outputPorts.some(o=>o.portId===q.portId&&nativeDocumentHash(o.contractRef)===nativeDocumentHash(input.contractRef))))
        if(upstream.length!==1)blockers.push('UPSTREAM_RELEASE_UNRESOLVED')
        else upstreamReleases.push({portId:input.portId,productRef:upstream[0].productRef,subjectHash:upstream[0].subjectHash})
      }
      const subject={tenantId:p.tenantId,productRef:product.ref,ports,profiles,upstreamReleases}
      return {subject,subjectHash:nativeDocumentHash(subject),eligible:blockers.length===0,blockers,authorized:false}
    }
    const consumptionScope=(p,projectId,authorize)=>{
      if(!text(p?.tenantId)||!text(p?.actorId)||!Array.isArray(p.roles)||!p.roles.includes('DATA_BP')||!text(projectId)||!Array.isArray(p.projectIds)||!p.projectIds.includes(projectId))fail('FORBIDDEN')
      if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
    }
    const publishedPortAllowed=(p,projectId,release,portId,authorize)=>{
      const subject={principal:p,projectId,productRef:release.productRef,releaseHash:release.subjectHash,portId}
      const proof=authorize(structuredClone(subject))
      return proof?.decision==='ALLOW'&&proof.tenantId===p.tenantId&&proof.actorId===p.actorId&&proof.projectId===projectId&&proof.portId===portId&&proof.productRef&&nativeDocumentHash(proof.productRef)===nativeDocumentHash(release.productRef)
    }
    // Only invoked after the project-scoped authorization check. This is metadata
    // discovery, not a credential, data-plane grant, or formal reuse decision.
    const readPublishedDocument=(tenantId,ref)=>{
      const row=db.prepare('SELECT * FROM native_revision WHERE tenant_id=? AND kind=? AND native_id=? AND version=?').get(tenantId,ref.kind,ref.id,ref.version)
      if(!row||row.domain_id!==ref.domainId)fail('NOT_FOUND')
      let result
      try{result=prepareNativeRevision(JSON.parse(row.document),tenantId,row.domain_id)}catch{fail('INVALID_NATIVE_DOCUMENT')}
      if(result.ref.contentHash!==row.content_hash||nativeDocumentHash(result.ref)!==nativeDocumentHash(ref))fail('NATIVE_HASH_MISMATCH')
      return result.document
    }
    const checkedRelease=(tenantId,release)=>{
      if(release?.tenantId!==tenantId||release.status!=='PUBLISHED'||release.authorized!==true)fail('INVALID_NATIVE_RELEASE')
      const {tenantId:tenant,productRef,ports,profiles,upstreamReleases}=release
      if(nativeDocumentHash({tenantId:tenant,productRef,ports,profiles,upstreamReleases})!==release.subjectHash)fail('NATIVE_HASH_MISMATCH')
      return release
    }
    const activeReservation=(tenant,id)=>db.prepare('SELECT r.* FROM native_change_reservation r WHERE r.tenant_id=? AND r.native_id=? AND NOT EXISTS(SELECT 1 FROM native_change_completion c WHERE c.tenant_id=r.tenant_id AND c.native_id=r.native_id AND c.generation=r.generation)').get(tenant,id)
    const activeHead=(tenant,id)=>{
      const completed=db.prepare("SELECT document FROM native_change_completion WHERE tenant_id=? AND native_id=? AND json_extract(document,'$.status')='COMPLETED' ORDER BY generation DESC LIMIT 1").get(tenant,id)
      if(completed){
        const doc=JSON.parse(completed.document)
        const row=db.prepare('SELECT document FROM native_release WHERE tenant_id=? AND native_id=? AND version=?').get(tenant,id,doc.productRef.version)
        if(!row)fail('ACTIVE_HEAD_UNRESOLVED')
        const release=checkedRelease(tenant,JSON.parse(row.document))
        if(release.subjectHash!==doc.releaseHash||nativeDocumentHash(release.productRef)!==nativeDocumentHash(doc.productRef))fail('ACTIVE_HEAD_UNRESOLVED')
        return release
      }
      const rows=db.prepare('SELECT document FROM native_release WHERE tenant_id=? AND native_id=?').all(tenant,id)
      if(rows.length>1)fail('ACTIVE_HEAD_UNRESOLVED')
      return rows.length?checkedRelease(tenant,JSON.parse(rows[0].document)):null
    }
    const assertChangeNotCancelled=(d,agreementHash)=>{
      const cancelled=db.prepare("SELECT 1 FROM native_change_completion c JOIN native_change_reservation r USING(tenant_id,native_id,generation) WHERE r.tenant_id=? AND r.demand_id=? AND json_extract(c.document,'$.agreementHash')=? AND json_extract(c.document,'$.status')='CANCELLED' LIMIT 1").get(d.tenantId,d.demandId,agreementHash)
      if(cancelled)fail('PRODUCT_CHANGE_CANCELLED')
    }
    const cancellationSubject=(p,r)=>{
      nativeOwner(p,r?.productRef?.domainId)
      if(!text(r.demandId)||!text(r.agreementHash)||!text(r.reason)||r.reason.length>2048)fail('INVALID_INPUT')
      readNative(p,r.productRef)
      const row=activeReservation(p.tenantId,r.productRef.id)
      if(!row||row.demand_id!==r.demandId)fail('NOT_FOUND')
      const reservation=JSON.parse(row.document)
      if(reservation.agreementHash!==r.agreementHash||nativeDocumentHash(reservation.productRef)!==nativeDocumentHash(r.productRef))fail('STALE_CONFIRMATION')
      const baseline=db.prepare('SELECT content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(p.tenantId,r.demandId)
      if(!baseline||baseline.content_hash!==r.agreementHash)fail('STALE_CONFIRMATION')
      const drow=getDemand.get(p.tenantId,r.demandId)
      if(!drow)fail('NOT_FOUND')
      const d=JSON.parse(drow.document)
      if(!['BASELINED','HANDED_OFF'].includes(d.status))fail('INVALID_TRANSITION')
      const subject={tenantId:p.tenantId,demandId:r.demandId,agreementHash:r.agreementHash,generation:row.generation,reservation,aggregateRevision:d.revision,componentStates:componentState(d),reason:r.reason}
      return {subject,subjectHash:nativeDocumentHash(subject),authorized:false}
    }
    const releasedChanges=(d,baseline,agreementHash)=>{
      assertChangeNotCancelled(d,agreementHash)
      const result=[]
      for(const change of baseline.resolvedProductChanges??[]){
        const row=db.prepare('SELECT document FROM native_release WHERE tenant_id=? AND native_id=? AND version=?').get(d.tenantId,change.productRef.id,change.productRef.version)
        if(!row)fail('PRODUCT_RELEASE_REQUIRED')
        const release=checkedRelease(d.tenantId,JSON.parse(row.document))
        if(nativeDocumentHash(release.productRef)!==nativeDocumentHash(change.productRef))fail('PRODUCT_RELEASE_REQUIRED')
        if(change.action==='REUSE'){
          if(release.subjectHash!==change.releaseHash)fail('PRODUCT_RELEASE_REQUIRED')
        }else{
          const completion=db.prepare('SELECT c.document FROM native_change_completion c JOIN native_change_reservation r USING(tenant_id,native_id,generation) WHERE r.tenant_id=? AND r.native_id=? AND r.demand_id=?').get(d.tenantId,change.productRef.id,d.demandId)
          if(!completion)fail('PRODUCT_RELEASE_REQUIRED')
          const doc=JSON.parse(completion.document)
          if(doc.status!=='COMPLETED'||doc.agreementHash!==agreementHash||doc.releaseHash!==release.subjectHash||nativeDocumentHash(doc.productRef)!==nativeDocumentHash(change.productRef))fail('PRODUCT_RELEASE_REQUIRED')
        }
        result.push({productRef:release.productRef,releaseHash:release.subjectHash})
      }
      return result
    }
    const reservedReleaseSubject=(p,r)=>{
      nativeOwner(p,r?.productRef?.domainId)
      if(!text(r.demandId)||!text(r.agreementHash))fail('INVALID_INPUT')
      const row=activeReservation(p.tenantId,r.productRef.id)
      if(!row||row.demand_id!==r.demandId)fail('NOT_FOUND')
      const reservation=JSON.parse(row.document)
      if(reservation.agreementHash!==r.agreementHash||nativeDocumentHash(reservation.productRef)!==nativeDocumentHash(r.productRef))fail('STALE_CONFIRMATION')
      const baselineRow=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(p.tenantId,r.demandId)
      if(!baselineRow||baselineRow.content_hash!==r.agreementHash)fail('STALE_CONFIRMATION')
      const baseline=JSON.parse(baselineRow.document)
      const change=baseline.resolvedProductChanges?.find(x=>nativeDocumentHash(x.productRef)===nativeDocumentHash(r.productRef))
      if(!change||change.action==='REUSE'||nativeDocumentHash({...change,agreementHash:r.agreementHash})!==nativeDocumentHash(reservation))fail('STALE_CONFIRMATION')
      const drow=getDemand.get(p.tenantId,r.demandId)
      if(!drow)fail('NOT_FOUND')
      const d=JSON.parse(drow.document)
      assertChangeNotCancelled(d,r.agreementHash)
      const prepared=releaseSubject(p,r)
      const blockers=[...prepared.blockers]
      const head=activeHead(p.tenantId,r.productRef.id)
      if(change.action==='CREATE'?head!==null:!head||head.subjectHash!==change.baseReleaseHash||nativeDocumentHash(head.productRef)!==nativeDocumentHash(change.baseProductRef))blockers.push('ACTIVE_HEAD_CHANGED')
      if(nativeDocumentHash(prepared.subject.ports)!==nativeDocumentHash(change.ports))blockers.push('PORTS_CHANGED')
      const required=[...new Set(change.bindings.map(b=>b.componentId))]
      const states=componentState(d).filter(s=>required.includes(s.componentId))
      if(states.length!==required.length||states.some(s=>s.status!=='HANDED_OFF'||s.handoff.agreementHash!==r.agreementHash||!s.handoff.nativeProductDelivery?.some(x=>nativeDocumentHash(x.productRef)===nativeDocumentHash(r.productRef))))blockers.push('IMPLEMENTATION_HANDOFF_REQUIRED')
      const subject={tenantId:p.tenantId,demandId:r.demandId,agreementHash:r.agreementHash,release:prepared.subject,componentStates:states,reservation}
      return {subject,subjectHash:nativeDocumentHash(subject),eligible:blockers.length===0,blockers,authorized:false}
    }
    const qualityPreparation=(p,r,resolveSource)=>{
      if(typeof resolveSource!=='function')fail('CAPABILITY_UNAVAILABLE')
      if((r.demandId===undefined)!==(r.agreementHash===undefined))fail('INVALID_INPUT')
      const prepared=r.demandId===undefined?releaseSubject(p,r):reservedReleaseSubject(p,r)
      if(!prepared.eligible)fail('NATIVE_RELEASE_GATE_REQUIRED')
      const release=prepared.subject.release??prepared.subject
      const plans=release.profiles.map(profile=>{
        const port=release.ports.outputPorts.find(x=>x.portId===profile.portId)
        if(!port)fail('NATIVE_PORT_REFERENCE_UNRESOLVED')
        const contract=readNative(p,port.contractRef)
        const sourceRef=resolveSource(structuredClone({principal:p,subjectHash:prepared.subjectHash,productRef:release.productRef,portId:port.portId,contractRef:port.contractRef}))
        let plan
        try{plan=compileContractQuality(contract.document,sourceRef)}catch{fail('QUALITY_EXECUTION_UNSUPPORTED')}
        return {portId:port.portId,plan}
      })
      if(!plans.length)fail('QUALITY_EXECUTION_UNSUPPORTED')
      const subject={tenantId:p.tenantId,productRef:release.productRef,subjectHash:prepared.subjectHash,plans}
      return {...subject,executionHash:nativeDocumentHash(subject)}
    }
    const checkQualityBatch=(preparation,batch)=>{
      const {batchHash,...body}=batch
      if(nativeDocumentHash(body)!==batchHash||batch.executionHash!==preparation.executionHash||batch.tenantId!==preparation.tenantId||batch.subjectHash!==preparation.subjectHash||nativeDocumentHash(batch.productRef)!==nativeDocumentHash(preparation.productRef)||!Array.isArray(batch.results)||batch.results.length!==preparation.plans.length)fail('QUALITY_EVIDENCE_STALE')
      let statuses
      try{statuses=preparation.plans.map((x,i)=>{
        if(batch.results[i]?.portId!==x.portId)throw Error('port mismatch')
        return validateContractQualityEvidence(x.plan,batch.results[i].evidence)
      })}catch{fail('INVALID_QUALITY_EVIDENCE')}
      const status=statuses.includes('ERROR')?'ERROR':statuses.includes('FAIL')?'FAIL':'PASS'
      if(status!==batch.status)fail('INVALID_QUALITY_EVIDENCE')
      return status
    }
    const requireQuality=(p,r,prepared,policy)=>{
      // All new releases require persisted execution evidence. There is no bypass flag.
      const preparation=qualityPreparation(p,r,policy?.resolveSource)
      if(preparation.subjectHash!==prepared.subjectHash)fail('STALE_CONFIRMATION')
      const row=db.prepare('SELECT document FROM native_quality_evidence WHERE tenant_id=? AND subject_hash=? ORDER BY sequence DESC LIMIT 1').get(p.tenantId,prepared.subjectHash)
      if(!row)fail('QUALITY_EVIDENCE_REQUIRED')
      const batch=JSON.parse(row.document)
      if(checkQualityBatch(preparation,batch)!=='PASS')fail('QUALITY_EVIDENCE_FAILED')
      return batch
    }
    const resolveChanges=(p,d,plan,components,authorize,authorizeChange)=>{
      consumptionScope(p,d.projectId,authorize)
      let validated
      try{validated=validateProductChangeSet(plan,components)}catch{fail('INVALID_PRODUCT_CHANGE_SET')}
      return validated.changes.map(change=>{
        if(change.action!=='REUSE'){
          if(typeof authorizeChange!=='function')fail('CAPABILITY_UNAVAILABLE')
          const target=change.targetProductRef
          const reservation=activeReservation(d.tenantId,target.id)
          if(reservation)fail('PRODUCT_CHANGE_RESERVED')
          const head=activeHead(d.tenantId,target.id)
          if(change.action==='CREATE'&&head)fail('PRODUCT_ALREADY_PUBLISHED')
          if(change.action==='EXTEND'&&(!head||nativeDocumentHash(head.productRef)!==nativeDocumentHash(change.baseProductRef)||head.subjectHash!==change.baseReleaseHash))fail('STALE_CONFIRMATION')
          if(db.prepare('SELECT 1 FROM native_release WHERE tenant_id=? AND native_id=? AND version=?').get(d.tenantId,target.id,target.version))fail('PRODUCT_ALREADY_PUBLISHED')
          const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,action:change.action,baseProductRef:change.baseProductRef,baseReleaseHash:change.baseReleaseHash,targetProductRef:target,bindings:change.bindings,components:components.filter(c=>change.bindings.some(b=>b.componentId===c.id))}
          const subjectHash=nativeDocumentHash(subject)
          const proof=authorizeChange(structuredClone({principal:p,subject,subjectHash}))
          if(proof?.decision!=='ALLOW'||proof.tenantId!==p.tenantId||proof.actorId!==p.actorId||proof.subjectHash!==subjectHash||proof.domainId!==target.domainId||!text(proof.authorizationId))fail('FORBIDDEN')
          const product=readPublishedDocument(d.tenantId,target)
          const read=(id,version)=>{
            const row=db.prepare("SELECT domain_id,content_hash FROM native_revision WHERE tenant_id=? AND kind='DataContract' AND native_id=? AND version=?").get(d.tenantId,id,version)
            if(!row)return null
            const ref={kind:'DataContract',domainId:row.domain_id,id,version,contentHash:row.content_hash}
            // Initial delegated construction supports same-domain documents only.
            if(ref.domainId!==target.domainId)fail('FORBIDDEN')
            return {ref,document:readPublishedDocument(d.tenantId,ref)}
          }
          let ports
          try{ports=resolveProductPorts({ref:target,document:product},d.tenantId,read)}catch{fail('NATIVE_PORT_REFERENCE_UNRESOLVED')}
          // Require released inputs; candidate-to-candidate dependencies are not yet supported.
          for(const input of ports.inputPorts){
            if(product.inputPorts.find(x=>x.id===input.portId).deprecated===true)continue
            const upstream=db.prepare('SELECT document FROM native_release WHERE tenant_id=?').all(d.tenantId).map(x=>checkedRelease(d.tenantId,JSON.parse(x.document))).filter(x=>x.ports.outputPorts.some(o=>nativeDocumentHash(o.contractRef)===nativeDocumentHash(input.contractRef)&&x.profiles.some(q=>q.portId===o.portId&&q.eligible)))
            if(upstream.length!==1)fail('UPSTREAM_RELEASE_UNRESOLVED')
            const output=upstream[0].ports.outputPorts.find(o=>nativeDocumentHash(o.contractRef)===nativeDocumentHash(input.contractRef)&&upstream[0].profiles.some(q=>q.portId===o.portId&&q.eligible))
            if(!publishedPortAllowed(p,d.projectId,upstream[0],output.portId,authorize))fail('FORBIDDEN')
          }
          const bindings=change.bindings.map(b=>{
            const port=ports.outputPorts.find(o=>o.portId===b.portId)
            if(!port||product.outputPorts.find(o=>o.id===b.portId).deprecated===true)fail('NOT_FOUND')
            const component=components.find(c=>c.id===b.componentId)
            if(component.type!=='DATASET')fail('PRODUCT_CHANGE_PROFILE_UNAVAILABLE')
            const contract=readPublishedDocument(d.tenantId,port.contractRef)
            const profile=assessDatasetProfile({product,contract,portId:b.portId,lifecycle:component.lifecycle,stage:'HANDOFF'})
            if(!profile.eligible)fail('PROFILE_INCOMPLETE')
            return {...b,contractRef:port.contractRef,profile}
          })
          return {action:change.action,productRef:target,baseProductRef:change.baseProductRef,baseReleaseHash:change.baseReleaseHash,bindings,ports,status:'CANDIDATE',delegationId:proof.authorizationId}
        }
        const ref=change.baseProductRef
        const row=db.prepare('SELECT document FROM native_release WHERE tenant_id=? AND native_id=? AND version=?').get(d.tenantId,ref.id,ref.version)
        if(!row)fail('NOT_FOUND')
        const release=checkedRelease(d.tenantId,JSON.parse(row.document))
        if(nativeDocumentHash(ref)!==nativeDocumentHash(release.productRef)||change.baseReleaseHash!==release.subjectHash)fail('STALE_CONFIRMATION')
        readPublishedDocument(d.tenantId,ref)
        const bindings=change.bindings.map(b=>{
          if(!publishedPortAllowed(p,d.projectId,release,b.portId,authorize))fail('FORBIDDEN')
          const port=release.ports.outputPorts.find(o=>o.portId===b.portId)
          if(!port||!release.profiles.some(q=>q.portId===b.portId&&q.eligible))fail('NOT_FOUND')
          readPublishedDocument(d.tenantId,port.contractRef)
          return {...b,contractRef:port.contractRef}
        })
        return {action:change.action,productRef:ref,releaseHash:release.subjectHash,bindings}
      })
    }
    const fulfillmentSubject=(d,r)=>{
      if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
      if(d.status!=='HANDED_OFF')fail('INVALID_TRANSITION')
      const row=db.prepare('SELECT revision,document FROM consumption_verification WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,d.demandId)
      if(!row||row.revision!==r.verificationRevision)fail('STALE_CONFIRMATION')
      const verification=JSON.parse(row.document)
      if(verification.agreementHash!==r.agreementHash)fail('STALE_CONFIRMATION')
      if(verification.componentStatus!=='PASS'||verification.consumptionStatus!=='PASS')fail('VERIFICATION_FAILED')
      const currentComponents=componentState(d)
      if(currentComponents.some(x=>x.status==='INVALIDATED'))fail('COMPONENT_REPAIR_REQUIRED')
      if(verification.componentStateHash!==hash(currentComponents))fail('STALE_CONFIRMATION')
      const baselineRow=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId)
      if(!baselineRow||baselineRow.content_hash!==r.agreementHash)fail('STALE_CONFIRMATION')
      const productReleases=releasedChanges(d,JSON.parse(baselineRow.document),r.agreementHash)
      if(productReleases.length&&nativeDocumentHash(productReleases)!==nativeDocumentHash(verification.productReleases??[]))fail('STALE_CONFIRMATION')
      const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,aggregateRevision:d.revision,agreementHash:r.agreementHash,verification,currentComponents,...(productReleases.length?{productReleases}:{})}
      const subjectHash=hash(subject)
      return {subject,subjectHash,row}
    }
    const repairSubject=(d,r)=>{
      if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
      if(d.status!=='HANDED_OFF')fail('INVALID_TRANSITION')
      assertChangeNotCancelled(d,r.agreementHash)
      const state=componentState(d).find(x=>x.componentId===r.componentId)
      if(!state||state.status!=='INVALIDATED')fail('INVALID_TRANSITION')
      if(state.invalidation.verificationRevision!==r.verificationRevision||state.handoff.agreementHash!==r.agreementHash)fail('STALE_CONFIRMATION')
      const agreement=db.prepare('SELECT document FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId)
      if(!agreement)fail('NOT_FOUND')
      if(unreadyDependencies(JSON.parse(agreement.document).components,r.componentId,componentState(d)).length)fail('DEPENDENCY_NOT_READY')
      const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,aggregateRevision:d.revision,agreementHash:r.agreementHash,state}
      const subjectHash=hash(subject)
      return {subject,subjectHash}
    }
    const handoffSubject=(d,r)=>{
      if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
      if(!['BASELINED','HANDED_OFF'].includes(d.status))fail('INVALID_TRANSITION')
      const row=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId)
      if(!row||row.content_hash!==r.agreementHash)fail('STALE_CONFIRMATION')
      const baseline=JSON.parse(row.document)
      assertChangeNotCancelled(d,row.content_hash)
      const component=baseline.components.find(c=>c.id===r.componentId)
      if(!component)fail('NOT_FOUND')
      if(db.prepare('SELECT 1 FROM component_handoff WHERE tenant_id=? AND demand_id=? AND component_id=?').get(d.tenantId,d.demandId,r.componentId))fail('ALREADY_HANDED_OFF')
      if(unreadyDependencies(baseline.components,component.id,componentState(d)).length)fail('DEPENDENCY_NOT_READY')
      let nativeDelivery
      try{nativeDelivery=deriveNativeDelivery(baseline.nativeContracts,baseline.components,component.id,d.tenantId)}catch{fail('INVALID_NATIVE_CONTRACTS')}
      const nativeProductDelivery=[]
      for(const change of baseline.resolvedProductChanges??[]){
        const bindings=change.bindings.filter(b=>b.componentId===component.id)
        if(!bindings.length)continue
        readPublishedDocument(d.tenantId,change.productRef)
        if(change.action!=='REUSE'){
          const reservation=activeReservation(d.tenantId,change.productRef.id)
          if(!reservation||reservation.demand_id!==d.demandId||JSON.parse(reservation.document).agreementHash!==row.content_hash)fail('PRODUCT_CHANGE_RESERVED')
        }
        const outputContractRefs=bindings.map(b=>{
          readPublishedDocument(d.tenantId,b.contractRef)
          const port=change.ports?.outputPorts.find(o=>o.portId===b.portId)
          return {portId:b.portId,contractRef:b.contractRef,consumptionRefs:b.consumptionRefs,...(port?{inputContractRefs:port.inputContractRefs}:{})}
        })
        nativeProductDelivery.push({action:change.action,productRef:change.productRef,componentId:component.id,componentRevision:component.revision,outputContractRefs,status:change.action==='REUSE'?'PUBLISHED':'CANDIDATE',...(change.releaseHash?{releaseHash:change.releaseHash}:{}),dataAccessGranted:false})
      }
      const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,aggregateRevision:d.revision,agreementHash:row.content_hash,component,packages:baseline.packages.filter(x=>x.componentId===component.id),...(nativeDelivery?{nativeDelivery}:{}),...(nativeProductDelivery.length?{nativeProductDelivery}:{})}
      const subjectHash=hash(subject)
      return {subject,subjectHash,row,baseline,component}
    }
    return {
      ...domain,
      // Discover current actionable proposals, not registered or superseded history.
      listNativeProposalTasks(p,r={}) {
        ensure()
        if(!text(p?.tenantId)||!text(p?.actorId)||!Array.isArray(p.roles)||!Array.isArray(p.projectIds)||!p.projectIds.every(text))fail('FORBIDDEN')
        const bp=p.roles.includes('DATA_BP'),owner=p.roles.includes('DATA_OWNER')
        if(bp===owner||owner&&(!Array.isArray(p.domainIds)||!p.domainIds.every(text)))fail('FORBIDDEN')
        if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['after','limit'].includes(k)))fail('INVALID_INPUT')
        const limit=r.limit??20,after=r.after??['','']
        if(!Number.isSafeInteger(limit)||limit<1||limit>100||!Array.isArray(after)||after.length!==2||!after.every(x=>typeof x==='string'&&x.length<=1024))fail('INVALID_INPUT')
        const rows=db.prepare(`SELECT n.demand_id,n.proposal_id,n.document,d.revision,
          rv.document AS review FROM native_proposal n
          JOIN demand d ON d.tenant_id=n.tenant_id AND d.demand_id=n.demand_id
          LEFT JOIN native_proposal_decision rv ON rv.tenant_id=n.tenant_id AND rv.demand_id=n.demand_id AND rv.proposal_id=n.proposal_id AND rv.stage='BP_REVIEW'
          LEFT JOIN native_proposal_decision ap ON ap.tenant_id=n.tenant_id AND ap.demand_id=n.demand_id AND ap.proposal_id=n.proposal_id AND ap.stage='OWNER_APPROVAL'
          JOIN intent_revision i ON i.tenant_id=n.tenant_id AND i.demand_id=n.demand_id
            AND i.revision=(SELECT max(j.revision) FROM intent_revision j WHERE j.tenant_id=n.tenant_id AND j.demand_id=n.demand_id)
          WHERE n.tenant_id=? AND (n.demand_id,n.proposal_id)>(?,?)
          AND json_extract(d.document,'$.status')='ANALYZING'
          AND json_extract(d.document,'$.projectId') IN (SELECT value FROM json_each(?))
          AND i.revision=json_extract(n.document,'$.subject.intentRevision')
          AND i.content_hash=json_extract(n.document,'$.subject.intentHash')
          AND ap.document IS NULL
          AND ((?=1 AND json_extract(d.document,'$.bpId')=? AND rv.document IS NULL)
            OR (?=1 AND rv.document IS NOT NULL
              AND json_extract(n.document,'$.subject.domainId') IN (SELECT value FROM json_each(?))
              AND json_extract(rv.document,'$.actorId')=json_extract(d.document,'$.bpId')))
          ORDER BY n.demand_id,n.proposal_id LIMIT ?`).all(p.tenantId,...after,JSON.stringify(p.projectIds),Number(bp),p.actorId,Number(owner),JSON.stringify(owner?p.domainIds:[]),limit+1)
        const items=rows.slice(0,limit).map(row=>{
          const proposal=JSON.parse(row.document),review=row.review===null?null:JSON.parse(row.review)
          const subject=proposal.subject
          if(nativeDocumentHash(subject)!==proposal.subjectHash||subject.tenantId!==p.tenantId||subject.demandId!==row.demand_id||subject.proposalId!==row.proposal_id||!p.projectIds.includes(subject.projectId))fail('NATIVE_HASH_MISMATCH')
          if(review){
            const {reviewHash,...body}=review
            if(nativeDocumentHash(body)!==reviewHash||review.subjectHash!==proposal.subjectHash)fail('NATIVE_HASH_MISMATCH')
          }
          return {demandId:row.demand_id,proposalId:row.proposal_id,projectId:subject.projectId,domainId:subject.domainId,productRef:subject.product.ref,subjectHash:proposal.subjectHash,...(review?{reviewHash:review.reviewHash}:{}),expectedRevision:row.revision,action:bp?'REVIEW':'APPROVE'}
        })
        const last=items.at(-1)
        return {items,nextCursor:rows.length>limit?[last.demandId,last.proposalId]:null}
      },
      // Only current, assigned collaboration questions. No raw evidence or internal reasons.
      listCollaborationTasks(p,r={}) {
        ensure()
        if(!text(p?.tenantId)||!text(p?.actorId)||!Array.isArray(p.roles)||!Array.isArray(p.projectIds)||!p.projectIds.every(text))fail('FORBIDDEN')
        const roles=p.roles.filter(x=>['BUSINESS','DATA_BP'].includes(x))
        if(!roles.length)fail('FORBIDDEN')
        if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['after','limit'].includes(k)))fail('INVALID_INPUT')
        const limit=r.limit??20,after=r.after??''
        if(!Number.isSafeInteger(limit)||limit<1||limit>100||typeof after!=='string'||after.length>1024)fail('INVALID_INPUT')
        const rows=db.prepare(`SELECT q.request_id,q.demand_id,q.document
          FROM review_request q JOIN demand d ON d.tenant_id=q.tenant_id AND d.demand_id=q.demand_id
          WHERE q.tenant_id=? AND q.request_id>?
          AND json_extract(q.document,'$.status')='OPEN'
          AND json_extract(q.document,'$.targetActorId')=?
          AND json_extract(q.document,'$.targetRole') IN (SELECT value FROM json_each(?))
          AND json_extract(d.document,'$.projectId') IN (SELECT value FROM json_each(?))
          AND json_extract(q.document,'$.projectId')=json_extract(d.document,'$.projectId')
          AND ((json_extract(q.document,'$.targetRole')='BUSINESS' AND json_extract(d.document,'$.requesterId')=?)
            OR (json_extract(q.document,'$.targetRole')='DATA_BP' AND json_extract(d.document,'$.bpId')=?))
          AND (json_extract(q.document,'$.intentRevision') IS NULL OR
            (json_extract(d.document,'$.status') IN ('ANALYZING','READY_FOR_REVIEW')
             AND json_extract(q.document,'$.intentRevision')=(SELECT max(i.revision) FROM intent_revision i WHERE i.tenant_id=q.tenant_id AND i.demand_id=q.demand_id)))
          AND (json_extract(q.document,'$.issueRevision') IS NULL OR EXISTS(
            SELECT 1 FROM issue_draft i WHERE i.tenant_id=q.tenant_id AND i.demand_id=q.demand_id
            AND i.issue_id=json_extract(q.document,'$.issueIds[0]')
            AND json_extract(i.document,'$.status')='WAITING_DECISION'
            AND json_extract(i.document,'$.revision')=json_extract(q.document,'$.issueRevision')))
          ORDER BY q.request_id LIMIT ?`).all(p.tenantId,after,p.actorId,JSON.stringify(roles),JSON.stringify(p.projectIds),p.actorId,p.actorId,limit+1)
        const items=rows.slice(0,limit).map(row=>{
          const q=JSON.parse(row.document)
          return {requestId:row.request_id,demandId:row.demand_id,projectId:q.projectId,question:q.question,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,action:'ANSWER'}
        })
        return {items,nextCursor:rows.length>limit?items.at(-1).requestId:null}
      },
      // Read-only task inbox. Unassigned drafts expose only claim metadata.
      listDemandTasks(p,r={}) {
        ensure()
        if(!text(p?.tenantId)||!text(p?.actorId)||!Array.isArray(p.roles)||!Array.isArray(p.projectIds)||!p.projectIds.every(text))fail('FORBIDDEN')
        const business=p.roles.includes('BUSINESS'),bp=p.roles.includes('DATA_BP')
        if(!business&&!bp)fail('FORBIDDEN')
        if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['after','limit'].includes(k)))fail('INVALID_INPUT')
        const limit=r.limit??20,after=r.after??''
        if(!Number.isSafeInteger(limit)||limit<1||limit>100||typeof after!=='string'||after.length>1024)fail('INVALID_INPUT')
        const rows=db.prepare(`SELECT demand_id,revision,
          json_extract(document,'$.projectId') AS projectId,
          json_extract(document,'$.title') AS title,
          json_extract(document,'$.status') AS status,
          json_extract(document,'$.bpId') AS bpId,
          json_extract(document,'$.requesterId') AS requesterId
          FROM demand WHERE tenant_id=? AND demand_id>?
          AND json_extract(document,'$.projectId') IN (SELECT value FROM json_each(?))
          AND ((?=1 AND json_extract(document,'$.requesterId')=?)
            OR (?=1 AND (json_extract(document,'$.bpId')=? OR
              (json_extract(document,'$.bpId') IS NULL AND json_extract(document,'$.status')='DRAFT'))))
          ORDER BY demand_id LIMIT ?`).all(p.tenantId,after,JSON.stringify(p.projectIds),Number(business),p.actorId,Number(bp),p.actorId,limit+1)
        const items=rows.slice(0,limit).map(row=>({demandId:row.demand_id,projectId:row.projectId,title:row.title,status:row.status,revision:row.revision,action:bp&&row.bpId===null&&row.requesterId!==p.actorId?'CLAIM':bp&&row.bpId===null&&!business?'CLAIM':'OPEN'}))
        return {items,nextCursor:rows.length>limit?items.at(-1).demandId:null}
      },
      discoverNativeProductCandidates(p,r,authorizeCandidate,authorizePublished){return transaction(()=>{
        consumptionScope(p,r?.projectId,authorizeCandidate)
        if(!text(r.demandId))fail('INVALID_INPUT')
        const d=storage.getDemand(p.tenantId,r.demandId)
        if(!d||d.bpId!==p.actorId||d.projectId!==r.projectId)fail('FORBIDDEN')
        if(r.query!==undefined&&(!text(r.query)||r.query.length>256))fail('INVALID_INPUT')
        const limit=r.limit??20
        if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail('INVALID_INPUT')
        const query=r.query?.trim().toLowerCase(),result=[]
        const rows=db.prepare("SELECT n.* FROM native_revision n WHERE n.tenant_id=? AND n.kind='DataProduct' AND NOT EXISTS(SELECT 1 FROM native_release r WHERE r.tenant_id=n.tenant_id AND r.native_id=n.native_id AND r.version=n.version) ORDER BY n.native_id,n.version").all(p.tenantId)
        for(const row of rows){
          const productRef={kind:'DataProduct',domainId:row.domain_id,id:row.native_id,version:row.version,contentHash:row.content_hash}
          const proof=authorizeCandidate(structuredClone({principal:p,projectId:r.projectId,demandId:r.demandId,productRef}))
          if(proof?.decision!=='ALLOW'||proof.tenantId!==p.tenantId||proof.actorId!==p.actorId||proof.projectId!==r.projectId||proof.demandId!==r.demandId||!proof.productRef||nativeDocumentHash(proof.productRef)!==nativeDocumentHash(productRef))continue
          if(activeReservation(p.tenantId,productRef.id))continue
          const doc=readPublishedDocument(p.tenantId,productRef)
          if(doc.deprecated===true||query&&![doc.id,doc.name,doc.description?.purpose].some(x=>text(x)&&x.toLowerCase().includes(query)))continue
          const head=activeHead(p.tenantId,productRef.id)
          if(head&&(typeof authorizePublished!=='function'||!head.profiles.some(q=>q.eligible&&publishedPortAllowed(p,r.projectId,head,q.portId,authorizePublished))))continue
          // Candidate metadata grants the product identity and declared same-domain output
          // port references only, not source data, contract SQL or upstream topology.
          const outputPorts=[]
          for(const port of doc.outputPorts??[]){
            if(port.deprecated===true||!text(port.version)||!text(port.contractId)||!text(port.id))continue
            const contract=db.prepare("SELECT domain_id,content_hash FROM native_revision WHERE tenant_id=? AND kind='DataContract' AND native_id=? AND version=?").get(p.tenantId,port.contractId,port.version)
            if(!contract||contract.domain_id!==productRef.domainId)continue
            const contractRef={kind:'DataContract',domainId:contract.domain_id,id:port.contractId,version:port.version,contentHash:contract.content_hash}
            readPublishedDocument(p.tenantId,contractRef)
            outputPorts.push({portId:port.id,contractRef})
          }
          if(!outputPorts.length)continue
          result.push({productRef,baseProductRef:head?.productRef??null,baseReleaseHash:head?.subjectHash??null,action:head?'EXTEND':'CREATE',name:doc.name??doc.id,purpose:doc.description?.purpose??'',outputPorts,status:'CANDIDATE',authorized:false,dataAccessGranted:false})
          if(result.length===limit)break
        }
        return result
      })},
      discoverNativeProducts(p,r,authorize){return transaction(()=>{
        consumptionScope(p,r?.projectId,authorize)
        if(r.query!==undefined&&(!text(r.query)||r.query.length>256))fail('INVALID_INPUT')
        const limit=r.limit??20
        if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail('INVALID_INPUT')
        const query=r.query?.trim().toLowerCase()
        const result=[]
        const rows=db.prepare('SELECT document FROM native_release WHERE tenant_id=? ORDER BY native_id,version').iterate(p.tenantId)
        for(const row of rows){
          const release=checkedRelease(p.tenantId,JSON.parse(row.document))
          const allowed=release.profiles.filter(q=>q.eligible&&publishedPortAllowed(p,r.projectId,release,q.portId,authorize))
          if(!allowed.length)continue
          const doc=readPublishedDocument(p.tenantId,release.productRef)
          if(query&&![doc.id,doc.name,doc.description?.purpose].some(x=>text(x)&&x.toLowerCase().includes(query)))continue
          const portIds=new Set(allowed.map(q=>q.portId))
          result.push({productRef:release.productRef,releaseHash:release.subjectHash,name:doc.name??doc.id,purpose:doc.description?.purpose??'',outputPorts:release.ports.outputPorts.filter(o=>portIds.has(o.portId)).map(({portId,contractRef})=>({portId,contractRef})),authorized:false,dataAccessGranted:false})
          if(result.length===limit)break
        }
        return result
      })},
      resolvePublishedPort(p,r,authorize){return transaction(()=>{
        consumptionScope(p,r?.projectId,authorize)
        const ref=r.productRef
        if(ref?.kind!=='DataProduct'||!text(ref.id)||!text(ref.version)||!text(ref.contentHash)||!text(r.portId)||!text(r.releaseHash))fail('INVALID_INPUT')
        const row=db.prepare('SELECT document FROM native_release WHERE tenant_id=? AND native_id=? AND version=?').get(p.tenantId,ref.id,ref.version)
        if(!row)fail('NOT_FOUND')
        const release=checkedRelease(p.tenantId,JSON.parse(row.document))
        if(!publishedPortAllowed(p,r.projectId,release,r.portId,authorize))fail('FORBIDDEN')
        if(nativeDocumentHash(ref)!==nativeDocumentHash(release.productRef)||r.releaseHash!==release.subjectHash)fail('STALE_CONFIRMATION')
        const port=release.ports.outputPorts.find(o=>o.portId===r.portId)
        if(!port||!release.profiles.some(q=>q.portId===port.portId&&q.eligible))fail('NOT_FOUND')
        const product=readPublishedDocument(p.tenantId,release.productRef)
        const contract=readPublishedDocument(p.tenantId,port.contractRef)
        // Do not expose other, potentially unauthorized, output/input ports.
        const declared=product.outputPorts.find(o=>o.id===port.portId)
        return {productRef:release.productRef,releaseHash:release.subjectHash,portId:port.portId,contractRef:port.contractRef,contract,productContext:{name:product.name??product.id,description:product.description??{},portDescription:declared?.description??''},authorized:false,dataAccessGranted:false}
      })},
      prepareNativeQuality(p,r,resolveSource){return transaction(()=>qualityPreparation(p,r,resolveSource))},
      recordNativeQuality(p,r,batch,resolveSource){return transaction(()=>{
        const preparation=qualityPreparation(p,r,resolveSource)
        checkQualityBatch(preparation,batch)
        db.prepare('INSERT INTO native_quality_evidence(tenant_id,subject_hash,batch_hash,document) VALUES(?,?,?,?)').run(p.tenantId,batch.subjectHash,batch.batchHash,JSON.stringify(batch))
        return structuredClone(batch)
      })},
      getNativeQualityEvidence(p,r){return transaction(()=>{
        readNative(p,r.productRef)
        const row=db.prepare('SELECT document FROM native_quality_evidence WHERE tenant_id=? AND batch_hash=? ORDER BY sequence DESC LIMIT 1').get(p.tenantId,r.batchHash)
        if(!row)fail('NOT_FOUND')
        const doc=JSON.parse(row.document)
        const {batchHash,...body}=doc
        if(batchHash!==r.batchHash||nativeDocumentHash(body)!==batchHash||nativeDocumentHash(doc.productRef)!==nativeDocumentHash(r.productRef))fail('NOT_FOUND')
        return doc
      })},
      prepareNativeChangeCancellation(p,r){return transaction(()=>cancellationSubject(p,r))},
      cancelNativeChange(p,r,authorize){return transaction(()=>{
        nativeOwner(p,r?.productRef?.domainId)
        if(!text(r.demandId)||!text(r.agreementHash)||!text(r.reason)||!text(r.subjectHash))fail('INVALID_INPUT')
        const existing=db.prepare('SELECT c.document FROM native_change_completion c JOIN native_change_reservation r USING(tenant_id,native_id,generation) WHERE r.tenant_id=? AND r.native_id=? AND r.demand_id=?').get(p.tenantId,r.productRef.id,r.demandId)
        if(existing){
          const doc=JSON.parse(existing.document)
          if(doc.status!=='CANCELLED')fail('PRODUCT_ALREADY_PUBLISHED')
          if(doc.agreementHash!==r.agreementHash||doc.approvalSubjectHash!==r.subjectHash||doc.reason!==r.reason||nativeDocumentHash(doc.productRef)!==nativeDocumentHash(r.productRef))fail('STALE_CONFIRMATION')
          return doc
        }
        const prepared=cancellationSubject(p,r)
        if(prepared.subjectHash!==r.subjectHash)fail('STALE_CONFIRMATION')
        if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
        const proof=authorize(structuredClone({principal:p,...prepared}))
        if(!proof||proof.actorId!==p.actorId||proof.subjectHash!==prepared.subjectHash||proof.humanConfirmed!==true||proof.workStopped!==true||!text(proof.authorizationId))fail('FORBIDDEN')
        const doc={productRef:prepared.subject.reservation.productRef,demandId:r.demandId,agreementHash:r.agreementHash,approvalSubjectHash:r.subjectHash,reason:r.reason,actorId:p.actorId,authorizationId:proof.authorizationId,status:'CANCELLED'}
        db.prepare('INSERT INTO native_change_completion VALUES(?,?,?,?)').run(p.tenantId,doc.productRef.id,prepared.subject.generation,JSON.stringify(doc))
        return doc
      })},
      prepareReservedNativeRelease(p,r){return transaction(()=>reservedReleaseSubject(p,r))},
      publishReservedNativeRelease(p,r,authorize,qualityPolicy){return transaction(()=>{
        nativeOwner(p,r?.productRef?.domainId)
        const existing=db.prepare('SELECT c.document FROM native_change_completion c JOIN native_change_reservation r USING(tenant_id,native_id,generation) WHERE r.tenant_id=? AND r.native_id=? AND r.demand_id=?').get(p.tenantId,r.productRef.id,r.demandId)
        if(existing){
          const completed=JSON.parse(existing.document)
          if(completed.status==='CANCELLED')fail('PRODUCT_CHANGE_CANCELLED')
          if(completed.demandId!==r.demandId||completed.agreementHash!==r.agreementHash||completed.approvalSubjectHash!==r.subjectHash||nativeDocumentHash(completed.productRef)!==nativeDocumentHash(r.productRef))fail('STALE_CONFIRMATION')
          const release=releaseRecord(p,r.productRef)
          if(!release)fail('NOT_FOUND')
          return release
        }
        const prepared=reservedReleaseSubject(p,r)
        if(prepared.subjectHash!==r.subjectHash)fail('STALE_CONFIRMATION')
        if(!prepared.eligible)fail('NATIVE_RELEASE_GATE_REQUIRED')
        if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
        const qualityEvidence=requireQuality(p,r,prepared,qualityPolicy)
        const proof=authorize(structuredClone({principal:p,...prepared,qualityEvidence}))
        if(proof?.qualityEvidenceHash!==qualityEvidence.batchHash)fail('FORBIDDEN')
        const v=proof?.verification,expected=prepared.subject.release.profiles.map(x=>x.portId).sort()
        if(!proof||proof.actorId!==p.actorId||proof.subjectHash!==prepared.subjectHash||proof.humanConfirmed!==true||proof.sourcesCurrent!==true||!text(proof.authorizationId)||v?.subjectHash!==prepared.subjectHash||v.independent!==true||v.status!=='PASS'||!text(v.evidenceRef)||!Array.isArray(v.portIds)||nativeDocumentHash([...v.portIds].sort())!==nativeDocumentHash(expected))fail('FORBIDDEN')
        if(requireQuality(p,r,prepared,qualityPolicy).batchHash!==qualityEvidence.batchHash)fail('QUALITY_EVIDENCE_STALE')
        const release=prepared.subject.release
        const doc={...release,subjectHash:nativeDocumentHash(release),authorizationId:proof.authorizationId,actorId:p.actorId,verification:{subjectHash:v.subjectHash,independent:true,status:'PASS',evidenceRef:v.evidenceRef,portIds:expected,qualityEvidenceHash:qualityEvidence.batchHash},status:'PUBLISHED',authorized:true}
        db.prepare("INSERT INTO native_release(tenant_id,native_id,version,document) VALUES(?,?,?,?)").run(p.tenantId,doc.productRef.id,doc.productRef.version,JSON.stringify(doc))
        const completion={productRef:doc.productRef,demandId:r.demandId,agreementHash:r.agreementHash,approvalSubjectHash:prepared.subjectHash,releaseHash:doc.subjectHash,status:'COMPLETED'}
        const reservation=activeReservation(p.tenantId,doc.productRef.id)
        db.prepare('INSERT INTO native_change_completion VALUES(?,?,?,?)').run(p.tenantId,doc.productRef.id,reservation.generation,JSON.stringify(completion))
        return doc
      })},
      getNativeActiveHead(p,ref){return transaction(()=>{
        nativeOwner(p,ref?.domainId)
        const release=activeHead(p.tenantId,ref.id)
        if(!release)fail('NOT_FOUND')
        nativeOwner(p,release.productRef.domainId)
        return release
      })},
      prepareNativeRelease(p,r){return transaction(()=>releaseSubject(p,r))},
      publishNativeRelease(p,r,authorize,qualityPolicy){return transaction(()=>{
        if(!text(r?.subjectHash))fail('INVALID_INPUT')
        const existing=releaseRecord(p,r.productRef)
        if(existing){
          if(existing.subjectHash!==r.subjectHash)fail('STALE_CONFIRMATION')
          return existing
        }
        if(activeReservation(p.tenantId,r.productRef.id)||activeHead(p.tenantId,r.productRef.id))fail('PRODUCT_CHANGE_RELEASE_GATE_REQUIRED')
        const prepared=releaseSubject(p,r)
        if(prepared.subjectHash!==r.subjectHash)fail('STALE_CONFIRMATION')
        if(!prepared.eligible)fail('NATIVE_RELEASE_GATE_REQUIRED')
        if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
        const qualityEvidence=requireQuality(p,r,prepared,qualityPolicy)
        const proof=authorize(structuredClone({principal:p,...prepared,qualityEvidence}))
        if(proof?.qualityEvidenceHash!==qualityEvidence.batchHash)fail('FORBIDDEN')
        const verification=proof?.verification
        const expected=prepared.subject.profiles.map(x=>x.portId).sort()
        if(!proof||proof.actorId!==p.actorId||proof.subjectHash!==prepared.subjectHash||proof.humanConfirmed!==true||proof.sourcesCurrent!==true||!text(proof.authorizationId)||verification?.subjectHash!==prepared.subjectHash||verification.independent!==true||verification.status!=='PASS'||!text(verification.evidenceRef)||!Array.isArray(verification.portIds)||nativeDocumentHash([...verification.portIds].sort())!==nativeDocumentHash(expected))fail('FORBIDDEN')
        if(requireQuality(p,r,prepared,qualityPolicy).batchHash!==qualityEvidence.batchHash)fail('QUALITY_EVIDENCE_STALE')
        const doc={...prepared.subject,subjectHash:prepared.subjectHash,authorizationId:proof.authorizationId,actorId:p.actorId,verification:{subjectHash:verification.subjectHash,independent:true,status:'PASS',evidenceRef:verification.evidenceRef,portIds:expected,qualityEvidenceHash:qualityEvidence.batchHash},status:'PUBLISHED',authorized:true}
        db.prepare("INSERT INTO native_release(tenant_id,native_id,version,document) VALUES(?,?,?,?)").run(p.tenantId,doc.productRef.id,doc.productRef.version,JSON.stringify(doc))
        return doc
      })},
      getNativeRelease(p,ref){return transaction(()=>{
        const result=releaseRecord(p,ref)
        if(!result)fail('NOT_FOUND')
        return result
      })},
      // Host-owned candidate registry. No Agent tool or publication authority.
      saveNativeProposal(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'native-proposal',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(d.status!=='ANALYZING')fail('INVALID_TRANSITION')
          if(!text(r.proposalId)||!text(r.domainId)||!Array.isArray(r.contracts)||!r.contracts.length||r.contracts.length>32)fail('INVALID_NATIVE_PROPOSAL')
          const intent=db.prepare('SELECT revision,content_hash FROM intent_revision WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,d.demandId)
          if(!intent||intent.revision!==r.intentRevision||intent.content_hash!==r.intentHash)fail('STALE_INTENT')
          let product,contracts,ports
          try{
            product=prepareNativeRevision(r.product,d.tenantId,r.domainId)
            contracts=r.contracts.map(c=>prepareNativeRevision(c,d.tenantId,r.domainId))
            if(product.ref.kind!=='DataProduct'||contracts.some(c=>c.ref.kind!=='DataContract'))throw Error('kind')
            const keys=contracts.map(c=>JSON.stringify([c.ref.id,c.ref.version]))
            if(new Set(keys).size!==keys.length)throw Error('duplicate')
            ports=resolveProductPorts(product,d.tenantId,(id,version)=>contracts.find(c=>c.ref.id===id&&c.ref.version===version))
            const bound=new Set([...ports.inputPorts,...ports.outputPorts].map(p=>JSON.stringify([p.contractRef.id,p.contractRef.version])))
            if(keys.some(k=>!bound.has(k)))throw Error('unbound')
          }catch{fail('INVALID_NATIVE_PROPOSAL')}
          const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,proposalId:r.proposalId,domainId:r.domainId,intentRevision:r.intentRevision,intentHash:r.intentHash,product,contracts,ports}
          const doc={subject,subjectHash:nativeDocumentHash(subject),status:'PROPOSED',authorized:false}
          if(db.prepare('SELECT 1 FROM native_proposal WHERE tenant_id=? AND demand_id=? AND proposal_id=?').get(d.tenantId,d.demandId,r.proposalId))fail('ALREADY_EXISTS')
          db.prepare('INSERT INTO native_proposal VALUES(?,?,?,?)').run(d.tenantId,d.demandId,r.proposalId,JSON.stringify(doc))
          event(d,'native.proposal_saved',r,{proposalId:r.proposalId,subjectHash:doc.subjectHash})
          return doc
        })
      })},
      getNativeProposal(p,r){return transaction(()=>{
        const {proposal,review,approval}=proposalRead(p,r,!p.roles.includes('DATA_BP'))
        return {proposal,review,approval,authorized:false}
      })},
      reviewNativeProposal(p,r,authorize){return transaction(()=>{
        const {d,proposal,review}=proposalRead(p,r)
        return receipt(p,r,'native-proposal-review',d.demandId,()=>{
          currentProposal(d,proposal,r)
          if(review)fail('ALREADY_EXISTS')
          if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
          const proof=authorize(structuredClone({principal:p,subject:proposal.subject,subjectHash:proposal.subjectHash}))
          if(proof?.actorId!==p.actorId||proof.subjectHash!==proposal.subjectHash||proof.humanConfirmed!==true||!text(proof.authorizationId))fail('FORBIDDEN')
          const body={subjectHash:proposal.subjectHash,actorId:p.actorId,authorizationId:proof.authorizationId,status:'REVIEWED',authorized:false}
          const doc={...body,reviewHash:nativeDocumentHash(body)}
          db.prepare('INSERT INTO native_proposal_decision VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,r.proposalId,'BP_REVIEW',JSON.stringify(doc))
          event(d,'native.proposal_reviewed',r,{proposalId:r.proposalId,reviewHash:doc.reviewHash})
          return doc
        })
      })},
      approveNativeProposal(p,r,authorize){return transaction(()=>{
        const {d,proposal,review,approval}=proposalRead(p,r,true)
        return receipt(p,r,'native-proposal-approval',d.demandId,()=>{
          currentProposal(d,proposal,r)
          if(approval)fail('ALREADY_EXISTS')
          if(!review||review.reviewHash!==r.reviewHash||review.subjectHash!==proposal.subjectHash||review.actorId!==d.bpId)fail('STALE_CONFIRMATION')
          const {reviewHash,...body}=review
          if(nativeDocumentHash(body)!==reviewHash)fail('NATIVE_HASH_MISMATCH')
          if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
          const proof=authorize(structuredClone({principal:p,subject:proposal.subject,subjectHash:proposal.subjectHash,reviewHash}))
          if(proof?.actorId!==p.actorId||proof.subjectHash!==proposal.subjectHash||proof.reviewHash!==reviewHash||proof.humanConfirmed!==true||!text(proof.authorizationId))fail('FORBIDDEN')
          for(const record of [...proposal.subject.contracts,proposal.subject.product])registerNative(p,record)
          const doc={subjectHash:proposal.subjectHash,reviewHash,actorId:p.actorId,authorizationId:proof.authorizationId,productRef:proposal.subject.product.ref,contractRefs:proposal.subject.contracts.map(c=>c.ref),status:'REGISTERED',authorized:false}
          db.prepare('INSERT INTO native_proposal_decision VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,r.proposalId,'OWNER_APPROVAL',JSON.stringify(doc))
          event(d,'native.proposal_registered',r,{proposalId:r.proposalId,productRef:doc.productRef})
          return doc
        })
      })},
      registerNativeRevision(p,r){return transaction(()=>{
        nativeOwner(p,r?.domainId)
        let result
        try{result=prepareNativeRevision(r.document,p.tenantId,r.domainId)}catch{fail('INVALID_NATIVE_DOCUMENT')}
        return registerNative(p,result)
      })},
      getNativeRevision(p,ref){return transaction(()=>readNative(p,ref))},
      saveDomainArtifact(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'domain-artifact',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(!['ANALYZING','READY_FOR_REVIEW'].includes(d.status))fail('INVALID_TRANSITION')
          let document
          try{document=validateDomainArtifact(r.kind,r.document,d)}catch{fail('INVALID_DOMAIN_ARTIFACT')}
          const next=db.prepare('SELECT coalesce(max(revision),0)+1 AS n FROM domain_artifact_revision WHERE tenant_id=? AND demand_id=? AND kind=? AND artifact_id=?').get(d.tenantId,d.demandId,r.kind,document.id).n
          if(document.revision!==next)fail('ARTIFACT_REVISION_CONFLICT')
          const contentHash=nativeDocumentHash(document)
          db.prepare('INSERT INTO domain_artifact_revision VALUES(?,?,?,?,?,?,?)').run(d.tenantId,d.demandId,r.kind,document.id,next,JSON.stringify(document),contentHash)
          event(d,'domain.artifact_saved',r,{kind:r.kind,id:document.id,revision:next,contentHash})
          return {kind:r.kind,document,contentHash,authorized:false}
        })
      })},
      getDomainArtifact(p,r){
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        if(!text(r.kind)||!text(r.id)||!Number.isSafeInteger(r.revision)||r.revision<1)fail('INVALID_INPUT')
        const row=artifactRow(d,r)
        if(!row)fail('NOT_FOUND')
        return {kind:row.kind,document:row.document,contentHash:row.contentHash,authorized:false}
      },
      // Host-only binding: sessionId must originate from the native runtime,
      // not from model arguments. One active BP session per demand.
      bindDemandSession(p,id,sessionId){return transaction(()=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        if(!text(sessionId)||sessionId.length>256)fail('INVALID_INPUT')
        const existing=db.prepare('SELECT * FROM demand_session WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id)
        if(existing){
          if(existing.session_id!==sessionId||existing.actor_id!==p.actorId||existing.project_id!==d.projectId)fail('SESSION_BINDING_CONFLICT')
        }else{
          if(db.prepare('SELECT 1 FROM demand_session WHERE session_id=?').get(sessionId))fail('SESSION_BINDING_CONFLICT')
          db.prepare('INSERT INTO demand_session VALUES(?,?,?,?,?)').run(d.tenantId,id,sessionId,p.actorId,d.projectId)
        }
        return {demandId:id,sessionId,projectId:d.projectId}
      })},
      getDemandSession(p,id){
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const row=db.prepare('SELECT * FROM demand_session WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id)
        if(!row)return null
        if(row.actor_id!==p.actorId||row.project_id!==d.projectId)fail('FORBIDDEN')
        return {demandId:id,sessionId:row.session_id,projectId:row.project_id}
      },
      // Host-only at-least-once delivery. A native receiver must deduplicate
      // eventId durably before acknowledging; this store cannot promise exactly once.
      discoverPendingResumeDemands(p,limit=20){return transaction(()=>{
        if(!p.roles.includes('DATA_BP')||!Array.isArray(p.projectIds)||!p.projectIds.every(x=>typeof x==='string'))fail('FORBIDDEN')
        if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail('INVALID_INPUT')
        if(!p.projectIds.length)return []
        const rows=db.prepare(`SELECT b.demand_id FROM demand_session b
          JOIN outbox_event e ON e.tenant_id=b.tenant_id AND e.demand_id=b.demand_id
          LEFT JOIN resume_receipt r ON r.event_id=e.event_id
          WHERE b.tenant_id=? AND b.actor_id=? AND b.project_id IN (SELECT value FROM json_each(?))
          AND r.event_id IS NULL AND json_extract(e.document,'$.type')='collaboration.responded'
          AND json_extract(e.document,'$.payload.to')='INVESTIGATING'
          GROUP BY b.demand_id ORDER BY MIN(e.aggregate_revision),b.demand_id LIMIT ?`).all(p.tenantId,p.actorId,JSON.stringify(p.projectIds),limit)
        return rows.map(row=>{const d=domain.get(p,row.demand_id);if(d.bpId!==p.actorId)fail('FORBIDDEN');return row.demand_id})
      })},
      pendingResumeEvents(p,id,limit=20){return transaction(()=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail('INVALID_INPUT')
        const binding=db.prepare('SELECT * FROM demand_session WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id)
        if(!binding||binding.actor_id!==p.actorId||binding.project_id!==d.projectId)fail('SESSION_BINDING_REQUIRED')
        return db.prepare(`SELECT e.document FROM outbox_event e LEFT JOIN resume_receipt r ON r.event_id=e.event_id
          WHERE e.tenant_id=? AND e.demand_id=? AND r.event_id IS NULL
          AND json_extract(e.document,'$.type')='collaboration.responded'
          AND json_extract(e.document,'$.payload.to')='INVESTIGATING'
          ORDER BY e.aggregate_revision LIMIT ?`).all(d.tenantId,id,limit).map(x=>{
          const e=JSON.parse(x.document)
          return {eventId:e.eventId,demandId:id,sessionId:binding.session_id,aggregateRevision:e.aggregateRevision}
        })
      })},
      acknowledgeResume(p,id,eventId,sessionId){return transaction(()=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const binding=db.prepare('SELECT * FROM demand_session WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id)
        if(!binding||binding.session_id!==sessionId||binding.actor_id!==p.actorId||binding.project_id!==d.projectId)fail('SESSION_BINDING_CONFLICT')
        const row=db.prepare('SELECT document FROM outbox_event WHERE tenant_id=? AND demand_id=? AND event_id=?').get(d.tenantId,id,eventId)
        if(!row)fail('NOT_FOUND')
        const e=JSON.parse(row.document)
        if(e.type!=='collaboration.responded'||e.payload.to!=='INVESTIGATING')fail('INVALID_RESUME_EVENT')
        db.prepare('INSERT INTO resume_receipt VALUES(?,?) ON CONFLICT(event_id) DO NOTHING').run(eventId,sessionId)
        return {eventId,sessionId,acknowledged:true}
      })},
      loadDemandState(p,id){return transaction(()=>{
        const demand=domain.get(p,id)
        const professional=p.roles.includes('DATA_BP')&&demand.bpId===p.actorId
        const row=db.prepare('SELECT revision,content_hash,content FROM intent_revision WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(demand.tenantId,id)
        const intent=row?{revision:row.revision,contentHash:row.content_hash,...JSON.parse(row.content)}:null
        const requests=db.prepare('SELECT document FROM review_request WHERE tenant_id=? AND demand_id=? ORDER BY request_id').all(demand.tenantId,id).map(x=>JSON.parse(x.document))
        const collaboration=requests.filter(q=>professional||(q.targetActorId===p.actorId&&p.roles.includes(q.targetRole))).map(q=>({id:q.id,issueIds:q.issueIds,status:q.status,question:q.question,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,stale:q.intentRevision!==undefined&&q.intentRevision!==intent?.revision,...(q.response?{response:q.response}:{})}))
        // Evidence locators and professional investigation details are not exposed to business users.
        const issues=professional?db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? ORDER BY issue_id').all(demand.tenantId,id).map(x=>{
          const issue=JSON.parse(x.document)
          const evidence=db.prepare('SELECT document FROM issue_evidence WHERE tenant_id=? AND demand_id=? AND issue_id=? ORDER BY evidence_id').all(demand.tenantId,id,issue.id).map(e=>{const v=JSON.parse(e.document);return {evidenceId:v.evidenceId,sourceId:v.sourceId,revision:v.revision,outcome:v.outcome,contentHash:v.contentHash,...(v.rule===undefined?{}:{rule:v.rule})}})
          return {...issue,stale:issue.intentRevision!==intent?.revision,evidence}
        }):[]
        return {demand,intent,issues,collaboration,authorized:false}
      })},
      prepareAgreementBaseline(p,id,revision,authorizeProduct,authorizeChange){return transaction(()=>baselineSubject(p,id,revision,authorizeProduct,authorizeChange))},
      baselineAgreement(p,r,authorize,authorizeProduct,authorizeChange){
        return transaction(()=>{
          const d=domain.get(p,r.demandId)
          if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
          return receipt(p,r,'agreement-baseline',d.demandId,()=>{
            if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
            const review=baselineSubject(p,r.demandId,r.draftRevision,authorizeProduct,authorizeChange)
            if(review.subjectHash!==r.subjectHash)fail('STALE_CONFIRMATION')
            if(review.blockers.some(b=>!['FORMAL_SPECIFICATION_VALIDATION_REQUIRED','HUMAN_AUTHORIZATION_REQUIRED'].includes(b)))fail('AGREEMENT_GATE_REQUIRED')
            if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
            const proof=authorize(structuredClone({principal:p,...review}))
            if(!proof||proof.subjectHash!==review.subjectHash||proof.actorId!==p.actorId||proof.humanConfirmed!==true||proof.specificationValidated!==true||proof.sourcesCurrent!==true||!text(proof.authorizationId))fail('FORBIDDEN')
            if((review.subject.draft.formalAgreement||review.subject.draft.productChangeSet)&&proof.referencesResolved!==true)fail('FORBIDDEN')
            const doc={...review.subject.draft,...(review.subject.resolvedProductChanges?{resolvedProductChanges:review.subject.resolvedProductChanges}:{}),...(review.subject.draft.formalAgreement?{formalAgreement:{...review.subject.draft.formalAgreement,status:'BASELINED'},resolvedArtifacts:review.subject.resolvedArtifacts,resolvedSupportingReferences:review.subject.resolvedSupportingReferences}:{}),status:'BASELINED',authorized:true,subjectHash:review.subjectHash,authorizationId:proof.authorizationId,...(text(proof.evidenceRef)?{authorizationEvidenceRef:proof.evidenceRef}:{}),...(text(proof.reviewEvidenceHash)?{reviewEvidenceHash:proof.reviewEvidenceHash}:{}),packages:review.subject.draft.packages.map(x=>({...x,authorized:false}))}
            const contentHash=hash(doc)
            for(const change of review.subject.resolvedProductChanges??[]){
              if(change.action==='REUSE')continue
              const generation=db.prepare('SELECT coalesce(max(generation),0)+1 AS n FROM native_change_reservation WHERE tenant_id=? AND native_id=?').get(d.tenantId,change.productRef.id).n
              db.prepare('INSERT INTO native_change_reservation VALUES(?,?,?,?,?,?)').run(d.tenantId,change.productRef.id,d.demandId,change.productRef.version,JSON.stringify({...change,agreementHash:contentHash}),generation)
            }
            db.prepare('INSERT INTO agreement_baseline VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,r.draftRevision,JSON.stringify(doc),contentHash)
            event({...d,status:'BASELINED'},'agreement.baselined',r,{revision:r.draftRevision,contentHash,authorizationId:proof.authorizationId})
            return {...doc,contentHash}
          })
        })
      },
      prepareFulfillment(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const {subject,subjectHash}=fulfillmentSubject(d,r)
        return {subject,subjectHash,authorized:false}
      })},
      fulfillDemand(p,r,authorize){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'demand-fulfillment',d.demandId,()=>{
          const {subject,subjectHash,row}=fulfillmentSubject(d,r)
          if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
          const proof=authorize(structuredClone({principal:p,subject,subjectHash}))
          if(!proof||proof.subjectHash!==subjectHash||proof.actorId!==p.actorId||proof.humanConfirmed!==true||proof.sourcesCurrent!==true||!text(proof.authorizationId))fail('FORBIDDEN')
          const doc={demandId:d.demandId,agreementHash:r.agreementHash,verificationRevision:row.revision,subjectHash,authorizationId:proof.authorizationId,...(text(proof.evidenceRef)?{authorizationEvidenceRef:proof.evidenceRef}:{}),...(text(proof.reviewEvidenceHash)?{reviewEvidenceHash:proof.reviewEvidenceHash}:{}),status:'FULFILLED'}
          db.prepare('INSERT INTO demand_fulfillment VALUES(?,?,?,?)').run(d.tenantId,d.demandId,row.revision,JSON.stringify(doc))
          event({...d,status:'FULFILLED'},'requirement.fulfilled',r,doc)
          return doc
        })
      })},
      getFulfillment(p,id){
        const d=domain.get(p,id)
        const row=db.prepare('SELECT document FROM demand_fulfillment WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id)
        if(!row)fail('NOT_FOUND')
        return JSON.parse(row.document)
      },
      prepareResponsibilityReview(p,r,resolve){return transaction(()=>{
        const d=storage.getDemand(p.tenantId,r.demandId)
        if(!d)fail('NOT_FOUND')
        return responsibilitySubject(p,d,r,resolve)
      })},
      recordResponsibilityReview(p,r,resolve,authorize){return transaction(()=>{
        const d=storage.getDemand(p.tenantId,r.demandId)
        if(!d)fail('NOT_FOUND')
        if(!p.roles?.includes('DATA_OWNER')||!p.projectIds?.includes(d.projectId))fail('FORBIDDEN')
        return receipt(p,r,'responsibility-review',d.demandId,()=>{
          const prepared=responsibilitySubject(p,d,r,resolve)
          if(prepared.subjectHash!==r.subjectHash)fail('STALE_CONFIRMATION')
          if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
          const proof=authorize(structuredClone({principal:p,...prepared}))
          if(proof?.subjectHash!==prepared.subjectHash||proof.actorId!==p.actorId||proof.humanConfirmed!==true||!text(proof.authorizationId)||!text(proof.evidenceRef))fail('FORBIDDEN')
          const {subject,subjectHash}=prepared
          const revision=(subject.previous?.revision??0)+1
          const doc={revision,componentId:r.componentId,eventRef:r.eventRef,agreementHash:r.agreementHash,subjectHash,actorId:p.actorId,authorizationId:proof.authorizationId,evidenceRef:proof.evidenceRef,organization:subject.organization,previousOwnerRef:subject.currentOwnerRef,ownerRef:r.newOwnerRef??subject.currentOwnerRef,decision:r.decision,reason:r.reason,valueAssessment:'NOT_ASSESSED',retirementAuthorized:false}
          if(db.prepare('SELECT 1 FROM responsibility_review WHERE tenant_id=? AND demand_id=? AND component_id=? AND event_ref=?').get(d.tenantId,d.demandId,r.componentId,r.eventRef))fail('ALREADY_EXISTS')
          db.prepare('INSERT INTO responsibility_review VALUES(?,?,?,?,?,?)').run(d.tenantId,d.demandId,r.componentId,revision,r.eventRef,JSON.stringify(doc))
          event(d,'responsibility.reviewed',r,{componentId:r.componentId,revision,decision:r.decision,subjectHash})
          return doc
        })
      })},
      getDeliveryWork(p,id){return transaction(()=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const row=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id)
        if(!row)fail('NOT_FOUND')
        const baseline=JSON.parse(row.document),states=componentState(d)
        const v=db.prepare('SELECT document FROM consumption_verification WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,id)
        const verification=v?JSON.parse(v.document):null
        let releaseBlocked=false,cancelled=false,releases=[]
        try{assertChangeNotCancelled(d,row.content_hash)}catch(error){if(error.code!=='PRODUCT_CHANGE_CANCELLED')throw error;cancelled=true}
        if(!cancelled&&d.status==='HANDED_OFF'){
          try{releases=releasedChanges(d,baseline,row.content_hash)}catch(error){if(error.code!=='PRODUCT_RELEASE_REQUIRED')throw error;releaseBlocked=true}
        }
        const verificationCurrent=!!verification&&verification.agreementHash===row.content_hash&&verification.componentStateHash===hash(states)&&(!releases.length||nativeDocumentHash(releases)===nativeDocumentHash(verification.productReleases??[]))
        return {...projectDeliveryWork({demand:d,baseline,agreementHash:row.content_hash,states,verification,verificationCurrent,releaseBlocked,cancelled}),responsibility:{...projectResponsibilityReview(baseline),items:projectResponsibilityReview(baseline).items.map(item=>{const review=latestResponsibility(d,item.componentId);return review?{...item,ownerRef:review.ownerRef,lastReview:review}:item})}}
      })},
      getComponentState(p,id){return transaction(()=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return componentState(d)
      })},
      prepareRehandoffComponent(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const {subject,subjectHash}=repairSubject(d,r)
        return {subject,subjectHash,authorized:false}
      })},
      rehandoffComponent(p,r,authorize){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'component-rehandoff',d.demandId,()=>{
          const {subject,subjectHash}=repairSubject(d,r)
          if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
          const proof=authorize(structuredClone({principal:p,subject,subjectHash}))
          if(!proof||proof.subjectHash!==subjectHash||proof.actorId!==p.actorId||proof.dependenciesReady!==true||proof.sourcesCurrent!==true||!text(proof.authorizationId)||!text(proof.implementationRef))fail('FORBIDDEN')
          const doc={componentId:r.componentId,verificationRevision:r.verificationRevision,agreementHash:r.agreementHash,subjectHash,authorizationId:proof.authorizationId,...(text(proof.evidenceRef)?{authorizationEvidenceRef:proof.evidenceRef}:{}),...(text(proof.reviewEvidenceHash)?{reviewEvidenceHash:proof.reviewEvidenceHash}:{}),implementationRef:proof.implementationRef,status:'HANDED_OFF'}
          db.prepare('INSERT INTO component_rehandoff VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,r.componentId,r.verificationRevision,JSON.stringify(doc))
          event(d,'component.rehanded_off',r,{componentId:r.componentId,verificationRevision:r.verificationRevision,implementationRef:proof.implementationRef})
          return doc
        })
      })},
      invalidateComponents(p,r,assess){
        return transaction(()=>{
          const d=domain.get(p,r.demandId)
          if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
          return receipt(p,r,'component-invalidation',d.demandId,()=>{
            if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
            if(d.status!=='HANDED_OFF')fail('INVALID_TRANSITION')
            const row=db.prepare('SELECT revision,document FROM consumption_verification WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,d.demandId)
            if(!row||row.revision!==r.verificationRevision)fail('STALE_CONFIRMATION')
            const verification=JSON.parse(row.document)
            if(verification.consumptionStatus!=='FAIL'&&verification.componentStatus==='PASS')fail('INVALID_TRANSITION')
            const baseline=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId)
            if(!baseline||baseline.content_hash!==r.agreementHash||verification.agreementHash!==r.agreementHash)fail('STALE_CONFIRMATION')
            const handoffs=db.prepare('SELECT document FROM component_handoff WHERE tenant_id=? AND demand_id=? ORDER BY component_id').all(d.tenantId,d.demandId).map(x=>JSON.parse(x.document))
            const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,aggregateRevision:d.revision,agreementHash:r.agreementHash,verification,handoffs}
            const subjectHash=hash(subject)
            if(typeof assess!=='function')fail('CAPABILITY_UNAVAILABLE')
            const proof=assess(structuredClone({principal:p,subject,subjectHash}))
            if(!proof||proof.subjectHash!==subjectHash||proof.actorId!==p.actorId||!text(proof.evidenceRef)||!Array.isArray(proof.impacts)||!proof.impacts.length)fail('FORBIDDEN')
            const ids=new Set()
            for(const impact of proof.impacts){
              if(!impact||!handoffs.some(h=>h.component.id===impact.componentId)||ids.has(impact.componentId)||!text(impact.reason))fail('INVALID_IMPACT')
              ids.add(impact.componentId)
            }
            if(verification.componentResults.some(x=>x.status==='FAIL'&&!ids.has(x.componentId)))fail('INVALID_IMPACT')
            try{validateConsumptionImpact(verification,[...ids])}catch{fail('INVALID_IMPACT')}
            let affected
            try{affected=affectedComponents(JSON.parse(baseline.document).components,[...ids])}catch{fail('INVALID_IMPACT')}
            const reasons=new Map(proof.impacts.map(x=>[x.componentId,x.reason]))
            const records=affected.map(componentId=>({componentId,reason:reasons.get(componentId)??'UPSTREAM_COMPONENT_INVALIDATED',verificationRevision:row.revision,agreementHash:r.agreementHash,subjectHash,evidenceRef:proof.evidenceRef,status:'INVALIDATED'}))
            for(const doc of records)db.prepare('INSERT INTO component_invalidation VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,row.revision,doc.componentId,JSON.stringify(doc))
            event(d,'component.invalidated',r,{verificationRevision:row.revision,componentIds:affected,agreementHash:r.agreementHash})
            return records
          })
        })
      },
      listComponentInvalidations(p,id){
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return db.prepare('SELECT document FROM component_invalidation WHERE tenant_id=? AND demand_id=? ORDER BY verification_revision,component_id').all(d.tenantId,id).map(x=>JSON.parse(x.document))
      },
      recordConsumptionVerification(p,r,verify){
        return transaction(()=>{
          const d=domain.get(p,r.demandId)
          if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
          return receipt(p,r,'consumption-verification',d.demandId,()=>{
            if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
            if(d.status!=='HANDED_OFF')fail('INVALID_TRANSITION')
            const row=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId)
            if(!row||row.content_hash!==r.agreementHash)fail('STALE_CONFIRMATION')
            const baseline=JSON.parse(row.document)
            const handoffs=db.prepare('SELECT document FROM component_handoff WHERE tenant_id=? AND demand_id=? ORDER BY component_id').all(d.tenantId,d.demandId).map(x=>JSON.parse(x.document))
            const currentComponents=componentState(d)
            if(currentComponents.some(x=>x.status==='INVALIDATED'))fail('COMPONENT_REPAIR_REQUIRED')
            const productReleases=releasedChanges(d,baseline,row.content_hash)
            const subject={tenantId:d.tenantId,projectId:d.projectId,demandId:d.demandId,aggregateRevision:d.revision,agreementHash:row.content_hash,baseline,handoffs,currentComponents,...(productReleases.length?{productReleases}:{})}
            const subjectHash=hash(subject)
            if(typeof verify!=='function')fail('CAPABILITY_UNAVAILABLE')
            const proof=verify(structuredClone({principal:p,subject,subjectHash}))
            if(!proof||proof.subjectHash!==subjectHash||proof.independent!==true||proof.sourcesCurrent!==true||!text(proof.evidenceRef))fail('FORBIDDEN')
            const results=proof.componentResults
            if(!Array.isArray(results)||results.length!==baseline.components.length||new Set(results.map(x=>x?.componentId)).size!==results.length||!baseline.components.every(c=>results.some(x=>x?.componentId===c.id&&['PASS','FAIL'].includes(x.status))))fail('INVALID_VERIFICATION_INPUT')
            let comparison
            try{comparison=compareAgreementConsumption(baseline,proof)}catch{fail('INVALID_VERIFICATION_INPUT')}
            const revision=db.prepare('SELECT coalesce(max(revision),0)+1 AS n FROM consumption_verification WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
            const doc={revision,agreementHash:row.content_hash,subjectHash,componentStateHash:hash(currentComponents),evidenceRef:proof.evidenceRef,inputHash:hash(baseline.formalAgreement?[proof.scenarios,results]:[proof.expected,proof.actual,proof.keys,results]),componentResults:results,...comparison,...(productReleases.length?{productReleases}:{}),authorized:false}
            db.prepare('INSERT INTO consumption_verification VALUES(?,?,?,?)').run(d.tenantId,d.demandId,revision,JSON.stringify(doc))
            event(d,comparison.consumptionStatus==='FAIL'?'counterexample.reported':'consumption.verified',r,{revision,agreementHash:row.content_hash,consumptionStatus:comparison.consumptionStatus,componentStatus:comparison.componentStatus})
            return doc
          })
        })
      },
      listConsumptionVerifications(p,id){
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return db.prepare('SELECT document FROM consumption_verification WHERE tenant_id=? AND demand_id=? ORDER BY revision').all(d.tenantId,id).map(x=>JSON.parse(x.document))
      },
      prepareHandoffComponent(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const {subject,subjectHash}=handoffSubject(d,r)
        return {subject,subjectHash,authorized:false}
      })},
      handoffComponent(p,r,authorize){
        return transaction(()=>{
          const d=domain.get(p,r.demandId)
          if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
          return receipt(p,r,'component-handoff',d.demandId,()=>{
            const {subject,subjectHash,row,baseline,component}=handoffSubject(d,r)
            if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
            const proof=authorize(structuredClone({principal:p,subject,subjectHash}))
            if(!proof||proof.subjectHash!==subjectHash||proof.actorId!==p.actorId||proof.dependenciesReady!==true||proof.sourcesCurrent!==true||!text(proof.authorizationId)||!text(proof.ownerRole))fail('FORBIDDEN')
            let developmentInput
            if(baseline.formalAgreement){
              try{
                developmentInput=deriveDevelopmentInput(baseline.formalAgreement,component.id,{...proof.developmentContext,handoffId:JSON.stringify([d.demandId,row.content_hash,component.id])})
                if(developmentInput){
                  const allowed=new Set((baseline.resolvedSupportingReferences??[]).filter(x=>x.ref.kind==='Evidence').map(x=>nativeDocumentHash(x.ref)))
                  if(!developmentInput.evidenceRefs.every(ref=>allowed.has(nativeDocumentHash(ref))))fail('INVALID_DEVELOPMENT_CONTEXT')
                }
              }catch{fail('INVALID_DEVELOPMENT_CONTEXT')}
            }
            const doc={...subject,subjectHash,authorizationId:proof.authorizationId,...(text(proof.evidenceRef)?{authorizationEvidenceRef:proof.evidenceRef}:{}),...(text(proof.reviewEvidenceHash)?{reviewEvidenceHash:proof.reviewEvidenceHash}:{}),...(text(proof.implementationRef)?{implementationRef:proof.implementationRef}:{}),ownerRole:proof.ownerRole,packages:subject.packages.map(x=>({...x,authorized:true})),...(developmentInput?{developmentInput}:{}),authorized:true,status:'HANDED_OFF'}
            db.prepare('INSERT INTO component_handoff VALUES(?,?,?,?)').run(d.tenantId,d.demandId,component.id,JSON.stringify(doc))
            const count=db.prepare('SELECT count(*) AS n FROM component_handoff WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
            event({...d,status:count===baseline.components.length?'HANDED_OFF':d.status},'component.handed_off',r,{componentId:component.id,agreementHash:row.content_hash,authorizationId:proof.authorizationId})
            return doc
          })
        })
      },
      listComponentHandoffs(p,id){
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return db.prepare('SELECT document FROM component_handoff WHERE tenant_id=? AND demand_id=? ORDER BY component_id').all(d.tenantId,id).map(x=>JSON.parse(x.document))
      },
      getAgreementBaseline(p,id){
        const d=domain.get(p,id)
        const row=db.prepare('SELECT document,content_hash FROM agreement_baseline WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id)
        if(!row)fail('NOT_FOUND')
        return {...JSON.parse(row.document),contentHash:row.content_hash}
      },
      saveAgreementDraft(p,r,authorizeProduct,authorizeChange){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'agreement-draft',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(!['ANALYZING','READY_FOR_REVIEW'].includes(d.status))fail('INVALID_TRANSITION')
          const intent=db.prepare('SELECT revision,content_hash,content FROM intent_revision WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,d.demandId)
          if(!intent||intent.revision!==r.intentRevision||intent.content_hash!==r.intentHash)fail('STALE_INTENT')
          let packages
          try{packages=deriveDraftPackages(r.components)}catch{fail('INVALID_COMPONENTS')}
          const components=r.components.some(isV11Component)?structuredClone(r.components):r.components.map(({id,type,action,workScope,specification})=>({id,type,action,workScope,specification:structuredClone(specification)}))
          let nativeContracts
          if(Object.hasOwn(r,'nativeContracts')){
            try{nativeContracts=validateNativeContracts(r.nativeContracts,components,d.tenantId)}catch{fail('INVALID_NATIVE_CONTRACTS')}
          }
          const revision=db.prepare('SELECT coalesce(max(revision),0)+1 AS n FROM agreement_draft_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
          let formalAgreement
          if(Object.hasOwn(r,'formalAgreement')){
            try{formalAgreement=validateFormalAgreement(r.formalAgreement,{tenantId:d.tenantId,demandId:d.demandId,revision,components})}catch{fail('INVALID_FORMAL_AGREEMENT')}
            if(formalAgreement.intentRef.revision!==intent.revision)fail('STALE_INTENT')
          }
          let productChangeSet
          if(Object.hasOwn(r,'productChangeSet')){
            if(nativeContracts)fail('CONFLICTING_PRODUCT_AUTHORITY')
            resolveChanges(p,d,r.productChangeSet,components,authorizeProduct,authorizeChange)
            productChangeSet=structuredClone(r.productChangeSet)
          }
          const doc={demandId:d.demandId,revision,intentRevision:intent.revision,intentHash:intent.content_hash,consumptionRequirements:JSON.parse(intent.content).consumptionRequirements,components,packages,...(productChangeSet?{productChangeSet}:{}),...(nativeContracts?{nativeContracts}:{}),...(formalAgreement?{formalAgreement}:{}),authorId:p.actorId,status:'DRAFT',authorized:false}
          const contentHash=hash(doc)
          db.prepare('INSERT INTO agreement_draft_revision VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,revision,JSON.stringify(doc),contentHash)
          event(d,'agreement.draft_updated',r,{revision,contentHash})
          return {...doc,contentHash}
        })
      })},
      getAgreementDraft(p,id,revision){
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const row=db.prepare('SELECT document,content_hash FROM agreement_draft_revision WHERE tenant_id=? AND demand_id=? AND revision=?').get(d.tenantId,id,revision)
        if(!row)fail('NOT_FOUND')
        return {...JSON.parse(row.document),contentHash:row.content_hash}
      },
      saveIntentDraft(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'intent-draft',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(d.status!=='ANALYZING')fail('INVALID_TRANSITION')
          const i=r.intent
          if(!i||!text(i.goal)||!Array.isArray(i.consumptionRequirements)||!i.consumptionRequirements.length||!i.consumptionRequirements.every(x=>x&&text(x.scenario)))fail('INVALID_INTENT_DRAFT')
          const intake=domain.getInitialIntake(p,d.demandId)
          if(!intake)fail('MISSING_INTAKE')
          const revision=db.prepare('SELECT coalesce(max(revision),0)+1 AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
          const content={goal:i.goal,consumptionRequirements:i.consumptionRequirements.map(x=>({scenario:x.scenario})),intakeHash:hash(intake),authorId:p.actorId,status:'DRAFT',authorized:false}
          const contentHash=hash(content)
          db.prepare('INSERT INTO intent_revision VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,revision,JSON.stringify(content),contentHash)
          event(d,'intent.updated',r,{revision,contentHash})
          return {demandId:d.demandId,revision,contentHash,...content}
        })
      })},
      getIntentDraft(p,id,revision){
        const d=domain.get(p,id)
        const row=db.prepare('SELECT * FROM intent_revision WHERE tenant_id=? AND demand_id=? AND revision=?').get(d.tenantId,id,revision)
        if(!row)fail('NOT_FOUND')
        return {demandId:id,revision,contentHash:row.content_hash,...JSON.parse(row.content)}
      },
      reportIssueDraft(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'issue-draft',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(d.status!=='ANALYZING')fail('INVALID_TRANSITION')
          if(!text(r.issueId)||!text(r.question)||!Number.isSafeInteger(r.intentRevision)||r.intentRevision<1||!text(r.intentHash))fail('INVALID_ISSUE_DRAFT')
          const intent=db.prepare('SELECT revision,content_hash FROM intent_revision WHERE tenant_id=? AND demand_id=? ORDER BY revision DESC LIMIT 1').get(d.tenantId,d.demandId)
          if(!intent||intent.revision!==r.intentRevision||intent.content_hash!==r.intentHash)fail('STALE_INTENT')
          if(db.prepare('SELECT 1 FROM issue_draft WHERE tenant_id=? AND demand_id=? AND issue_id=?').get(d.tenantId,d.demandId,r.issueId))fail('ISSUE_EXISTS')
          const issue={id:r.issueId,demandId:d.demandId,intentRevision:r.intentRevision,intentHash:r.intentHash,question:r.question,status:'OPEN',revision:1,authorId:p.actorId,authorized:false}
          db.prepare('INSERT INTO issue_draft VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,r.issueId,r.intentRevision,JSON.stringify(issue))
          event(d,'issue.opened',r,{issueId:r.issueId,intentRevision:r.intentRevision})
          return issue
        })
      })},
      // Read-only preflight. This is not a formal resolution decision.
      inspectIssueResolution(p,id,issueId){return transaction(()=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const row=db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? AND issue_id=?').get(d.tenantId,id,issueId)
        if(!row)fail('NOT_FOUND')
        const issue=JSON.parse(row.document)
        const latest=db.prepare('SELECT max(revision) AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id).n
        const evidence=db.prepare('SELECT document FROM issue_evidence WHERE tenant_id=? AND demand_id=? AND issue_id=?').all(d.tenantId,id,issueId).map(x=>JSON.parse(x.document))
        const requests=db.prepare('SELECT document FROM review_request WHERE tenant_id=? AND demand_id=?').all(d.tenantId,id).map(x=>JSON.parse(x.document)).filter(q=>q.issueIds.includes(issueId))
        const blockers=[]
        if(d.status!=='ANALYZING'||issue.status!=='VERIFYING')blockers.push('INVALID_TRANSITION')
        if(issue.intentRevision!==latest)blockers.push('STALE_INTENT')
        if(requests.some(q=>q.status==='OPEN'))blockers.push('COLLABORATION_PENDING')
        if(!evidence.some(e=>e.intentRevision===latest&&e.outcome==='PASS'&&e.assurance==='INDEPENDENT_CHECK'))blockers.push('PASS_EVIDENCE_MISSING')
        if(evidence.some(e=>e.intentRevision===latest&&e.outcome==='FAIL'))blockers.push('NEGATIVE_EVIDENCE_REVIEW_REQUIRED')
        // Neither a generic PASS nor a collaboration answer proves all obligations.
        blockers.push('TYPED_OBLIGATION_DECISION_REQUIRED')
        return {demandId:id,issueId,aggregateRevision:d.revision,issueRevision:issue.revision,intentRevision:latest,blockers,canResolve:false,authorized:false}
      })},
      saveIssueObligations(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'issue-obligations',d.demandId,()=>{
          const current=decisionSubject(p,r.demandId,r.issueId)
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          const intentRevision=current.subject.issue.intentRevision
          try{checkEvidenceObligations({obligations:r.obligations,evidence:[],intentRevision})}catch{fail('INVALID_INPUT')}
          const obligations=r.obligations.map(({id,sourceId,sourceRevision,method,rule})=>({id,sourceId,sourceRevision,method,...(rule===undefined?{}:{rule})}))
          const revision=(current.subject.obligationSet?.revision??0)+1
          const doc={revision,intentRevision,obligations,authorId:p.actorId,authorized:false}
          db.prepare('INSERT INTO issue_obligation_set VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,r.issueId,revision,JSON.stringify(doc))
          event(d,'issue.obligations_updated',r,{issueId:r.issueId,revision})
          return doc
        })
      })},
      prepareIssueDecision(p,id,issueId){return transaction(()=>decisionSubject(p,id,issueId))},
      recordIssueReview(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'issue-review',d.demandId,()=>{
          if(!text(r.decisionId)||!text(r.issueId)||!text(r.reason)||!['ACCEPT','REJECT'].includes(r.choice))fail('INVALID_INPUT')
          const current=decisionSubject(p,r.demandId,r.issueId)
          if(current.subjectHash!==r.subjectHash||d.revision!==r.expectedRevision)fail('STALE_CONFIRMATION')
          let counterevidenceDispositions
          if(Object.hasOwn(r,'counterevidenceDispositions')){
            const {evidence,issue,obligationSet}=current.subject
            if(r.choice!=='ACCEPT'||!checkCounterevidenceReview({evidence,intentRevision:issue.intentRevision,obligations:obligationSet?.obligations??[],dispositions:r.counterevidenceDispositions}).allAddressed)fail('INVALID_COUNTEREVIDENCE_REVIEW')
            counterevidenceDispositions=r.counterevidenceDispositions.map(({rejectedEvidenceId,rejectedEvidenceHash,replacementEvidenceId,replacementEvidenceHash,reason})=>({rejectedEvidenceId,rejectedEvidenceHash,replacementEvidenceId,replacementEvidenceHash,reason}))
          }
          const doc={decisionId:r.decisionId,subject:current.subject,subjectHash:current.subjectHash,choice:r.choice,reason:r.reason,actorId:p.actorId,recordedAt:new Date().toISOString(),authorized:false,...(counterevidenceDispositions?{counterevidenceDispositions}:{})}
          db.prepare('INSERT INTO issue_review_decision VALUES(?,?,?,?,?)').run(d.tenantId,d.demandId,r.issueId,r.decisionId,JSON.stringify(doc))
          event(d,'issue.review_recorded',r,{issueId:r.issueId,decisionId:r.decisionId,choice:r.choice,subjectHash:r.subjectHash})
          return doc
        })
      })},
      getIssueReview(p,id,decisionId){return transaction(()=>{
        const d=domain.get(p,id)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        const row=db.prepare('SELECT document FROM issue_review_decision WHERE tenant_id=? AND demand_id=? AND decision_id=?').get(d.tenantId,id,decisionId)
        if(!row)fail('NOT_FOUND')
        return JSON.parse(row.document)
      })},
      // Host-side resolution eligibility only: human authorization and live source
      // verification remain mandatory before a formal state transition.
      inspectReviewedResolution(p,id,issueId,decisionId){return transaction(()=>reviewedResolution(p,id,issueId,decisionId))},
      prepareReviewedResolution(p,r){return transaction(()=>{
        const check=reviewedResolution(p,r.demandId,r.issueId,r.decisionId)
        if(!check.reviewEligible)fail('ISSUE_GATE_REQUIRED')
        const current=decisionSubject(p,r.demandId,r.issueId)
        if(current.subject.aggregateRevision!==r.expectedRevision)fail('REVISION_CONFLICT')
        const row=db.prepare('SELECT document FROM issue_review_decision WHERE tenant_id=? AND demand_id=? AND issue_id=? AND decision_id=?').get(p.tenantId,r.demandId,r.issueId,r.decisionId)
        const review=JSON.parse(row.document)
        return {...current,decisionId:r.decisionId,review,reviewHash:nativeDocumentHash(review),authorized:false}
      })},
      // Host-only, synchronous trusted authorization/revalidation inside the transaction.
      // External network verification must be performed before this call; the host
      // must validate a current scoped attestation here. No model tool registration.
      resolveReviewedIssue(p,r,authorize){
        return transaction(()=>{
          const d=domain.get(p,r.demandId)
          if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
          return receipt(p,r,'issue-resolution',d.demandId,()=>{
            if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
            const check=reviewedResolution(p,r.demandId,r.issueId,r.decisionId)
            if(!check.reviewEligible)fail('ISSUE_GATE_REQUIRED')
            const current=decisionSubject(p,r.demandId,r.issueId)
            if(typeof authorize!=='function')fail('CAPABILITY_UNAVAILABLE')
            const reviewRow=db.prepare('SELECT document FROM issue_review_decision WHERE tenant_id=? AND demand_id=? AND issue_id=? AND decision_id=?').get(d.tenantId,d.demandId,r.issueId,r.decisionId)
            const review=JSON.parse(reviewRow.document)
            const reviewHash=nativeDocumentHash(review)
            const proof=authorize(structuredClone({principal:p,decisionId:r.decisionId,...current,review,reviewHash}))
            if(!proof||proof.subjectHash!==current.subjectHash||proof.actorId!==p.actorId||proof.decisionId!==r.decisionId||proof.humanConfirmed!==true||proof.sourcesCurrent!==true||!text(proof.authorizationId))fail('FORBIDDEN')
            if(review.counterevidenceDispositions?.length&&proof.reviewHash!==reviewHash)fail('FORBIDDEN')
            const issue=current.subject.issue
            const next={...issue,status:'RESOLVED',revision:issue.revision+1,resolution:{decisionId:r.decisionId,subjectHash:current.subjectHash,authorizationId:proof.authorizationId,...(text(proof.evidenceRef)?{authorizationEvidenceRef:proof.evidenceRef}:{}),...(text(proof.reviewEvidenceHash)?{reviewEvidenceHash:proof.reviewEvidenceHash}:{}),...(review.counterevidenceDispositions?.length?{reviewHash}:{})},authorized:true}
            db.prepare('UPDATE issue_draft SET document=? WHERE tenant_id=? AND demand_id=? AND issue_id=?').run(JSON.stringify(next),d.tenantId,d.demandId,issue.id)
            event(d,'issue.transitioned',r,{issueId:issue.id,from:issue.status,to:next.status,issueRevision:next.revision,decisionId:r.decisionId,authorizationId:proof.authorizationId})
            return next
          })
        })
      },
      advanceIssue(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'issue-transition',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(d.status!=='ANALYZING')fail('INVALID_TRANSITION')
          const row=db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? AND issue_id=?').get(d.tenantId,d.demandId,r.issueId)
          if(!row)fail('NOT_FOUND')
          const issue=JSON.parse(row.document)
          const latest=db.prepare('SELECT max(revision) AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
          if(issue.intentRevision!==latest)fail('STALE_INTENT')
          if(issue.revision!==r.expectedIssueRevision)fail('REVISION_CONFLICT')
          if(!mayTransition('Issue',issue.status,r.next)||!text(r.reason))fail('INVALID_TRANSITION')
          // Formal resolution and exceptional dispositions require a future typed
          // obligation/decision gate; a generic PASS is not sufficient.
          if(['RESOLVED','DEFERRED','NOT_APPLICABLE','WAITING_DECISION'].includes(r.next))fail('ISSUE_GATE_REQUIRED')
          const requests=db.prepare('SELECT document FROM review_request WHERE tenant_id=? AND demand_id=?').all(d.tenantId,d.demandId).map(x=>JSON.parse(x.document))
          if(requests.some(q=>q.status==='OPEN'&&q.issueIds.includes(issue.id)))fail('COLLABORATION_PENDING')
          const next={...issue,status:r.next,revision:issue.revision+1,authorized:false}
          db.prepare('UPDATE issue_draft SET document=? WHERE tenant_id=? AND demand_id=? AND issue_id=?').run(JSON.stringify(next),d.tenantId,d.demandId,issue.id)
          event(d,'issue.transitioned',r,{issueId:issue.id,from:issue.status,to:next.status,issueRevision:next.revision,reason:r.reason,actorId:p.actorId})
          return next
        })
      })},
      listIssueDrafts(p,id){
        const d=domain.get(p,id)
        const latest=db.prepare('SELECT max(revision) AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,id).n
        return db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? ORDER BY issue_id').all(d.tenantId,id).map(row=>{const issue=JSON.parse(row.document);return {...issue,stale:issue.intentRevision!==latest}})
      },
      async verifyIssueEvidence(p,r,verifier,signal){
        p=structuredClone(p);r=structuredClone(r)
        const check=()=>{
          const d=domain.get(p,r.demandId)
          if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
          if(!text(r.evidenceId)||!text(r.issueId)||!text(r.commandId)||!text(r.idempotencyKey))fail('INVALID_INPUT')
          return d
        }
        const currentIssue=d=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(d.status!=='ANALYZING')fail('INVALID_TRANSITION')
          const row=db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? AND issue_id=?').get(d.tenantId,d.demandId,r.issueId)
          if(!row)fail('NOT_FOUND')
          const issue=JSON.parse(row.document)
          const latest=db.prepare('SELECT max(revision) AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
          if(issue.intentRevision!==latest)fail('STALE_INTENT')
          return issue
        }
        const d=check()
        const old=storage.getReceipt(p.tenantId,r.idempotencyKey)
        if(old)return transaction(()=>receipt(p,r,'verify-issue',check().demandId,()=>{throw Error('RECEIPT_MISSING')}))
        currentIssue(d)
        const evidence=await verifyCandidate({candidate:r.candidate,principal:structuredClone(p),demandId:d.demandId,verifier,signal})
        signal?.throwIfAborted()
        return transaction(()=>{
          const fresh=check()
          return receipt(p,r,'verify-issue',fresh.demandId,()=>{
            const issue=currentIssue(fresh)
            const doc={...evidence,evidenceId:r.evidenceId,issueId:issue.id,intentRevision:issue.intentRevision,authorized:false}
            db.prepare('INSERT INTO issue_evidence VALUES(?,?,?,?,?)').run(fresh.tenantId,fresh.demandId,issue.id,r.evidenceId,JSON.stringify(doc))
            event(fresh,'evidence.recorded',r,{issueId:issue.id,evidenceId:r.evidenceId,outcome:doc.outcome})
            return doc
          })
        })
      },
      listIssueEvidence(p,id,issueId){
        const d=domain.get(p,id)
        return db.prepare('SELECT document FROM issue_evidence WHERE tenant_id=? AND demand_id=? AND issue_id=? ORDER BY evidence_id').all(d.tenantId,id,issueId).map(row=>JSON.parse(row.document))
      },
      requestIssueCollaboration(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'issue-collaboration',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(d.status!=='ANALYZING')fail('INVALID_TRANSITION')
          if(!text(r.issueId)||!text(r.requestId)||!text(r.reason))fail('INVALID_INPUT')
          const row=db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? AND issue_id=?').get(d.tenantId,d.demandId,r.issueId)
          if(!row)fail('NOT_FOUND')
          const issue=JSON.parse(row.document)
          const latest=db.prepare('SELECT max(revision) AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
          if(issue.intentRevision!==latest)fail('STALE_INTENT')
          const existing=db.prepare('SELECT document FROM review_request WHERE tenant_id=? AND demand_id=?').all(d.tenantId,d.demandId).map(x=>JSON.parse(x.document))
          if(existing.some(q=>q.status==='OPEN'&&q.issueIds.includes(issue.id)))fail('COLLABORATION_ALREADY_OPEN')
          if(!['OPEN','INVESTIGATING'].includes(issue.status))fail('ISSUE_NOT_OPEN')
          const waiting={...issue,status:'WAITING_DECISION',revision:issue.revision+(issue.status==='OPEN'?2:1)}
          const subject={issueId:issue.id,issueRevision:waiting.revision,intentRevision:issue.intentRevision,intentHash:issue.intentHash,question:issue.question,reason:r.reason}
          const q={...bindQuestion(d,{id:r.requestId,question:issue.question,targetRole:r.targetRole,issueIds:[issue.id]},{revision:d.revision,contentHash:hash(subject)}),intentRevision:issue.intentRevision,issueRevision:waiting.revision,reason:r.reason,authorized:false}
          db.prepare('INSERT INTO review_snapshot VALUES(?,?,?,?)').run(d.tenantId,d.demandId,r.requestId,JSON.stringify(subject))
          db.prepare('INSERT INTO review_request VALUES(?,?,?,?)').run(d.tenantId,q.id,d.demandId,JSON.stringify(q))
          db.prepare('UPDATE issue_draft SET document=? WHERE tenant_id=? AND demand_id=? AND issue_id=?').run(JSON.stringify(waiting),d.tenantId,d.demandId,issue.id)
          event(d,'collaboration.requested',r,{requestIds:[q.id],subjectHash:q.subjectHash,issueId:issue.id,from:issue.status,to:waiting.status,issueRevision:waiting.revision})
          return q
        })
      })},
      openAnalysisReview(p,r){return transaction(()=>{
        const d=domain.get(p,r.demandId)
        if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
        return receipt(p,r,'review',d.demandId,()=>{
          if(d.revision!==r.expectedRevision)fail('REVISION_CONFLICT')
          if(!['ANALYZING','READY_FOR_REVIEW'].includes(d.status))fail('INVALID_TRANSITION')
          if(!text(r.analysisId)||!r.analysis||typeof r.analysis!=='object'||Array.isArray(r.analysis)||!Array.isArray(r.questions)||!r.questions.length)fail('INVALID_INPUT')
          const subjectHash=hash(r.analysis)
          const requests=r.questions.map(q=>bindQuestion(d,q,{revision:d.revision,contentHash:subjectHash}))
          db.prepare('INSERT INTO review_snapshot VALUES(?,?,?,?)').run(d.tenantId,d.demandId,r.analysisId,JSON.stringify(r.analysis))
          for(const q of requests)db.prepare('INSERT INTO review_request VALUES(?,?,?,?)').run(d.tenantId,q.id,d.demandId,JSON.stringify(q))
          event(d,'collaboration.requested',r,{requestIds:requests.map(q=>q.id),subjectHash})
          return {analysisId:r.analysisId,demandId:d.demandId,subjectRevision:d.revision,subjectHash,requestCount:requests.length,authorized:false,stage:'AWAITING_COLLABORATION'}
        })
      })},
      getCollaboration(p,id){ensure();return readRequest(p,id)},
      answerCollaboration(p,r){return transaction(()=>{
        const q=readRequest(p,r.requestId)
        const d=domain.get(p,q.demandId)
        return receipt(p,r,'answer',d.demandId,()=>{
          if(q.intentRevision!==undefined){
            const latest=db.prepare('SELECT max(revision) AS n FROM intent_revision WHERE tenant_id=? AND demand_id=?').get(d.tenantId,d.demandId).n
            if(q.intentRevision!==latest||!['ANALYZING','READY_FOR_REVIEW'].includes(d.status))fail('STALE_CONFIRMATION')
          }
          const answer=answerQuestion(q,p,r)
          if(q.issueRevision!==undefined){
            const row=db.prepare('SELECT document FROM issue_draft WHERE tenant_id=? AND demand_id=? AND issue_id=?').get(d.tenantId,d.demandId,q.issueIds[0])
            if(!row)fail('STALE_CONFIRMATION')
            const issue=JSON.parse(row.document)
            if(issue.status!=='WAITING_DECISION'||issue.revision!==q.issueRevision)fail('STALE_CONFIRMATION')
            const next={...issue,status:'INVESTIGATING',revision:issue.revision+1}
            db.prepare('UPDATE issue_draft SET document=? WHERE tenant_id=? AND demand_id=? AND issue_id=?').run(JSON.stringify(next),d.tenantId,d.demandId,issue.id)
          }
          db.prepare('UPDATE review_request SET document=? WHERE tenant_id=? AND request_id=?').run(JSON.stringify(answer),p.tenantId,q.id)
          event(d,'collaboration.responded',r,{requestId:q.id,subjectHash:q.subjectHash,...(q.issueRevision!==undefined?{issueId:q.issueIds[0],from:'WAITING_DECISION',to:'INVESTIGATING',issueRevision:q.issueRevision+1}:{})})
          return answer
        })
      })},
      close() { if (!closed) { db.close(); closed = true } },
    }
  } catch (error) {
    db.close()
    throw error
  }
}
