/** Local relational storage for requirement commands. Not a production auth gateway. */
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, openSync, closeSync } from 'node:fs'
import { dirname } from 'node:path'
import { createDemandStore } from './commands.mjs'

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
      else if (version !== 1 && version !== 2) throw new Error('Unsupported requirement database schema: ' + version)
      if (version < 2) db.exec(migration2)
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
    return {
      ...createDemandStore(storage),
      close() { if (!closed) { db.close(); closed = true } },
    }
  } catch (error) {
    db.close()
    throw error
  }
}
