import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = path => readFileSync(new URL(path, import.meta.url));
const json = path => JSON.parse(read(path));
const blob = bytes => createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
const pins = [
  ['odcs/3.2.0', 'f934075459fce0a20a3c8260dd2076872f91e2b9'],
  ['odps/1.1.0', '3384d244d3a81182189f123b3b374b4241f70be1']
];
test('ST01/ST02 official standard files and licenses match independent pinned Git identities', () => {
  const manifest = json('../standards/manifest.json');
  assert.equal(manifest.standards.length, 2);
  for (const [dir, expected] of pins) {
    const path = dir+'/schema.json';
    const entry = manifest.standards.find(x => x.path === path);
    assert.ok(entry);
    assert.equal(entry.gitBlob, expected);
    const bytes = read('../standards/'+path);
    assert.equal(blob(bytes), expected);
    assert.notEqual(blob(Buffer.concat([bytes, Buffer.from(' ')])), expected);
    assert.equal(blob(read('../standards/'+dir+'/LICENSE')), '261eeb9e9f8b2b4b0d119366dda99c6fd7d35c64');
    assert.equal(JSON.parse(bytes).$schema, 'https://json-schema.org/draft/2019-09/schema');
  }
});
test('G04 recovered V1.1 reference retains all original object kinds and field inventory', () => {
  const bytes = read('./fixtures/v11-domain-schema.recovered.json');
  const schema = JSON.parse(bytes);
  const inventory = json('./fixtures/v11-field-coverage.json');
  assert.equal(blob(bytes), inventory.sourceBlob);
  assert.equal(schema.$id, 'urn:requirement-engineering:v1.1');
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  const kinds = ['Demand','SourceMaterial','BusinessIntent','SemanticSpecification','CapabilityAssessment','SolutionProposal','Issue','Decision','Claim','Evidence','VerificationObligation','Agreement','DevelopmentInputPackage','CollaborationRequest','VerificationResult'];
  assert.deepEqual(schema.oneOf.map(x=>x.properties.kind.const), kinds);
  assert.deepEqual(inventory.objects.map(x=>x.kind), kinds);
  for (const row of inventory.objects) {
    const d = schema.$defs[row.kind];
    assert.deepEqual(d.required, row.required);
    assert.deepEqual(Object.keys(d.properties).filter(k=>!d.required.includes(k)), row.optional);
    assert.equal(d.additionalProperties, false);
  }
  assert.equal(inventory.objects.reduce((n,x)=>n+x.required.length,0),177);
  assert.deepEqual(schema.$defs.DeliveryComponent.required, inventory.componentRequired);
  assert.deepEqual(schema.$defs.DeliverySpecification.oneOf.map(x=>x.$ref.split('/').pop()), inventory.deliveryTypes.map(x=>x.name));
  for (const row of inventory.deliveryTypes) assert.deepEqual(schema.$defs[row.name].required,row.required);
});
