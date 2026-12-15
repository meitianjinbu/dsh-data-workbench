import { useEffect, useMemo, useRef, useState } from 'react'
import { candidateDiff, inspectContract, type Change, type PortView, type RuleView } from './contract-view.ts'
import type { CandidateResult } from '../types.ts'
type Section = 'structure' | 'quality' | 'sla' | 'context' | 'native' | 'review'
const labels: Record<Section, string> = { structure: '结构与语义', quality: '质量规则', sla: '服务等级', context: 'Context', native: '原生文档', review: '本地候选审阅' }
function Rules({ items }: { items: RuleView[] }) {
  return items.length ? <ul>{items.map(item => <li key={item.pointer}><code>{item.pointer}</code><pre>{JSON.stringify(item.rule, null, 2)}</pre></li>)}</ul> : <p>未声明相关规则</p>
}
export function ContractWorkspace({ view, validate }: { view: PortView; validate: (json: string, signal: AbortSignal) => Promise<CandidateResult> }) {
  const [section, select] = useState<Section>('structure')
  const [filter, setFilter] = useState('')
  const [draft, setDraft] = useState(() => JSON.stringify(view.contract, null, 2))
  const [changes, setChanges] = useState<Change[] | undefined>()
  const [validation, setValidation] = useState<CandidateResult>()
  const [checking, setChecking] = useState(false)
  const pending = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => pending.current?.abort(), [])
  function resetValidation() {
    pending.current?.abort()
    pending.current = undefined
    setChecking(false)
    setValidation(undefined)
  }
  async function checkCandidate() {
    resetValidation()
    const controller = new AbortController()
    pending.current = controller
    setChecking(true)
    try {
      const result = await validate(draft, controller.signal)
      if (!controller.signal.aborted && pending.current === controller) setValidation(result)
    } catch {
      if (!controller.signal.aborted && pending.current === controller) setValidation({ status: 'unavailable', authorized: false })
    } finally {
      if (pending.current === controller) { pending.current = undefined; setChecking(false) }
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
    {section === 'review' && <><p>本地草稿，不保存、不发布。结构校验不代表业务审核或变更授权。</p><label>候选 JSON<textarea rows={18} style={{ width: '100%' }} value={draft} onChange={e => { resetValidation(); setDraft(e.target.value); setChanges(undefined); setAccepted(false); setError('') }} /></label>
      <button onClick={() => { try { setChanges(candidateDiff(view.contract, JSON.parse(draft))); setError(''); setAccepted(false) } catch (e) { setChanges(undefined); setError(e instanceof Error ? e.message : 'INVALID_CANDIDATE') } }}>比较候选</button>
      {error && <p role="alert">{error}</p>}
      {changes && <><p>{changes.length} 项结构差异</p><ul>{changes.map(change => <li key={change.path}><code>{change.path}</code> · {change.kind}<pre>{JSON.stringify({ before: change.before, after: change.after }, null, 2)}</pre></li>)}</ul><button disabled={checking} onClick={() => void checkCandidate()}>{checking ? '校验中…' : 'Host 标准校验'}</button><button disabled={checking || validation?.status !== 'valid'} onClick={() => setAccepted(true)}>接受为本地候选</button></>}
      {validation?.status === 'valid' && <p role="status">标准结构校验通过 · {validation.candidateHash}</p>}
      {validation?.status === 'invalid' && <div role="alert">{validation.code}<ul>{validation.issues.map((issue, i) => <li key={i}>{issue.path || '/'} · {issue.keyword}</li>)}</ul></div>}
      {validation?.status === 'unavailable' && <p role="alert">基线或授权不可用，请重新打开资源。</p>}
      {accepted && <p role="status">候选已在本地接受，尚未提交 Host。</p>}
      <button onClick={() => { resetValidation(); setDraft(JSON.stringify(view.contract, null, 2)); setChanges(undefined); setAccepted(false); setError('') }}>恢复基线</button></>}
  </section>
}
