import { useEffect, useMemo, useRef, useState } from 'react'
import { candidateDiff, inspectContract, type Change, type PortView, type RuleView } from './contract-view.ts'
import { verifyRecoveredCandidate } from './candidate-recovery.ts'
import { prepareCandidateSave, matchesReceipt } from './candidate-save.ts'
import type { CandidateResult, PortRequest, CandidateRevisionResult, SaveCandidateRequest, SaveCandidateResult, CandidateRecoveryResult } from '../types.ts'
type Section = 'structure' | 'quality' | 'sla' | 'context' | 'native' | 'review'
const labels: Record<Section, string> = { structure: '结构与语义', quality: '质量规则', sla: '服务等级', context: 'Context', native: '原生文档', review: '本地候选审阅' }
function Rules({ items }: { items: RuleView[] }) {
  return items.length ? <ul>{items.map(item => <li key={item.pointer}><code>{item.pointer}</code><pre>{JSON.stringify(item.rule, null, 2)}</pre></li>)}</ul> : <p>未声明相关规则</p>
}
export function ContractWorkspace({ view, port, validate, revision, save, recover }: {
  view: PortView; port: PortRequest
  validate: (json: string, signal: AbortSignal) => Promise<CandidateResult>
  revision: (signal: AbortSignal) => Promise<CandidateRevisionResult>
  save: (request: SaveCandidateRequest, signal: AbortSignal) => Promise<SaveCandidateResult>
  recover: (id: string, signal: AbortSignal) => Promise<CandidateRecoveryResult>
}) {
  const [section, select] = useState<Section>('structure')
  const [filter, setFilter] = useState('')
  const [draft, setDraft] = useState(() => JSON.stringify(view.contract, null, 2))
  const [changes, setChanges] = useState<Change[] | undefined>()
  const [validation, setValidation] = useState<CandidateResult>()
  const [observedRevision, setObservedRevision] = useState<number>()
  const [saving, setSaving] = useState(false)
  const [receipt, setReceipt] = useState<SaveCandidateResult>()
  const [saveError, setSaveError] = useState('')
  const command = useRef<SaveCandidateRequest | undefined>(undefined)
  const savePending = useRef<AbortController | undefined>(undefined)
  const [recoveryId, setRecoveryId] = useState('')
  const [recovering, setRecovering] = useState(false)
  const recoveryPending = useRef<AbortController | undefined>(undefined)
  const [checking, setChecking] = useState(false)
  const pending = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => { pending.current?.abort(); savePending.current?.abort(); recoveryPending.current?.abort() }, [])
  function resetValidation() {
    pending.current?.abort()
    pending.current = undefined
    setChecking(false)
    setValidation(undefined)
    setObservedRevision(undefined)
  }
  async function checkCandidate() {
    resetValidation()
    const controller = new AbortController()
    pending.current = controller
    setChecking(true)
    try {
      const current = await revision(controller.signal)
      if (current.status !== 'available') throw Error('REVISION_UNAVAILABLE')
      const result = await validate(draft, controller.signal)
      if (!controller.signal.aborted && pending.current === controller) {
        setObservedRevision(current.revision)
        setValidation(result)
      }
    } catch {
      if (!controller.signal.aborted && pending.current === controller) setValidation({ status: 'unavailable', authorized: false })
    } finally {
      if (pending.current === controller) { pending.current = undefined; setChecking(false) }
    }
  }
  async function persistCandidate() {
    if (savePending.current || receipt?.status === 'CANDIDATE') return
    if (!command.current) {
      if (!validation || observedRevision === undefined) return
      try {
        command.current = prepareCandidateSave(port, view.contractRef.contentHash, draft, validation, observedRevision, crypto.randomUUID())
      } catch { setSaveError('候选尚未准备完成'); return }
    }
    const request = command.current
    const controller = new AbortController()
    savePending.current = controller
    setSaving(true)
    setSaveError('')
    try {
      const result = await save(request, controller.signal)
      if (controller.signal.aborted || savePending.current !== controller) return
      if (matchesReceipt(request, result)) setReceipt(result)
      else setSaveError('保存结果未确认。可使用同一命令重试；不得自动重新基线化。')
    } catch {
      if (!controller.signal.aborted) setSaveError('保存结果未知，请使用同一命令重试。')
    } finally {
      if (savePending.current === controller) { savePending.current = undefined; setSaving(false) }
    }
  }
  async function restoreCandidate() {
    if (command.current || saving || recoveryPending.current || !recoveryId.trim()) return
    if (draft !== JSON.stringify(view.contract, null, 2)) { setSaveError('请先保留或恢复当前草稿，避免覆盖未保存编辑。'); return }
    const controller = new AbortController()
    recoveryPending.current = controller
    setRecovering(true)
    setSaveError('')
    try {
      const id = recoveryId.trim()
      const result = await recover(id, controller.signal)
      const restored = await verifyRecoveredCandidate(result, port, id, view.contractRef.contentHash, view.contract)
      if (controller.signal.aborted || recoveryPending.current !== controller) return
      if (!restored) { setSaveError('候选不可用或基线不匹配'); return }
      resetValidation()
      setDraft(restored)
      setChanges(candidateDiff(view.contract, JSON.parse(restored)))
      setAccepted(false)
      setReceipt(undefined)
    } catch { if (!controller.signal.aborted) setSaveError('候选恢复失败') }
    finally {
      if (recoveryPending.current === controller) { recoveryPending.current = undefined; setRecovering(false) }
    }
  }
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState('')
  const { fields, quality, sla } = useMemo(() => inspectContract(view.contract), [view.contract])
  const visible = fields.filter(x => [x.name, x.object, String(x.field.description ?? '')].some(s => s.toLowerCase().includes(filter.toLowerCase())))
  return <section aria-label="授权端口契约" style={{ overflow: 'auto', padding: 12, height: '100%' }}>
    <header><h2>{view.productName} / {view.port.id}</h2><p>{view.contractRef.id} · {view.contractRef.version}</p><p>已发布元数据 · 不授予数据访问权限</p></header>
    <nav aria-label="契约视图">{(Object.keys(labels) as Section[]).map(key => <button key={key} aria-pressed={section === key} onClick={() => select(key)}>{labels[key]}</button>)}</nav>
    {section === 'structure' && <><label>查找字段<input value={filter} onChange={e => setFilter(e.target.value)} /></label><table><thead><tr><th>对象 / 字段</th><th>类型</th><th>说明</th></tr></thead><tbody>{visible.map(x => <tr key={x.pointer}><td style={{ paddingInlineStart: 8 + x.depth * 16 }}>{x.object} / {x.name}</td><td>{String(x.field.logicalType ?? '—')}</td><td>{String(x.field.description ?? '—')}</td></tr>)}</tbody></table>{!visible.length && <p>无匹配字段</p>}</>}
    {section === 'quality' && <Rules items={quality} />}
    {section === 'sla' && <Rules items={sla} />}
    {section === 'context' && <pre>{JSON.stringify(view.contract.context ?? null, null, 2)}</pre>}
    {section === 'native' && <pre>{JSON.stringify(view.contract, null, 2)}</pre>}
    {section === 'review' && <><label>已保存候选 ID<input disabled={recovering || saving} value={recoveryId} onChange={e => setRecoveryId(e.target.value)} /></label><button disabled={recovering || saving || checking || command.current !== undefined || !recoveryId.trim()} onClick={() => void restoreCandidate()}>{recovering ? '恢复中…' : '恢复已保存候选'}</button><p>候选仅保存到当前项目，不发布。结构校验不代表业务审核或变更授权。</p><label>候选 JSON<textarea disabled={recovering || saving || command.current !== undefined} rows={18} style={{ width: '100%' }} value={draft} onChange={e => { resetValidation(); setDraft(e.target.value); setChanges(undefined); setAccepted(false); setError('') }} /></label>
      <button disabled={saving || command.current !== undefined} onClick={() => { try { setChanges(candidateDiff(view.contract, JSON.parse(draft))); setError(''); setAccepted(false) } catch (e) { setChanges(undefined); setError(e instanceof Error ? e.message : 'INVALID_CANDIDATE') } }}>比较候选</button>
      {error && <p role="alert">{error}</p>}
      {changes && <><p>{changes.length} 项结构差异</p><ul>{changes.map(change => <li key={change.path}><code>{change.path}</code> · {change.kind}<pre>{JSON.stringify({ before: change.before, after: change.after }, null, 2)}</pre></li>)}</ul><button disabled={checking || saving || command.current !== undefined} onClick={() => void checkCandidate()}>{checking ? '校验中…' : 'Host 标准校验'}</button><button disabled={checking || saving || command.current !== undefined || validation?.status !== 'valid'} onClick={() => setAccepted(true)}>接受为本地候选</button></>}
      {validation?.status === 'valid' && <p role="status">标准结构校验通过 · {validation.candidateHash}</p>}
      {validation?.status === 'invalid' && <div role="alert">{validation.code}<ul>{validation.issues.map((issue, i) => <li key={i}>{issue.path || '/'} · {issue.keyword}</li>)}</ul></div>}
      {validation?.status === 'unavailable' && <p role="alert">基线或授权不可用，请重新打开资源。</p>}
      {accepted && <><p role="status">已接受本地候选，可保存项目变更工件。</p><button disabled={saving || receipt?.status === 'CANDIDATE'} onClick={() => void persistCandidate()}>{saving ? '保存中…' : saveError ? '重试同一保存命令' : '保存项目候选'}</button></>}
      {saveError && <p role="alert">{saveError}</p>}
      {receipt?.status === 'CANDIDATE' && <p role="status">已保存项目候选 {receipt.id} · {receipt.contentHash} · 未发布</p>}
      <button disabled={saving || (command.current !== undefined && receipt?.status !== 'CANDIDATE')} onClick={() => { command.current = undefined; setReceipt(undefined); setSaveError(''); resetValidation(); setDraft(JSON.stringify(view.contract, null, 2)); setChanges(undefined); setAccepted(false); setError('') }}>恢复基线</button></>}
  </section>
}
