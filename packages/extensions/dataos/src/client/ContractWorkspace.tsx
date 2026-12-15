import { useMemo, useState } from 'react'
import { candidateDiff, inspectContract, type Change, type PortView, type RuleView } from './contract-view.ts'
type Section = 'structure' | 'quality' | 'sla' | 'context' | 'native' | 'review'
const labels: Record<Section, string> = { structure: '结构与语义', quality: '质量规则', sla: '服务等级', context: 'Context', native: '原生文档', review: '本地候选审阅' }
function Rules({ items }: { items: RuleView[] }) {
  return items.length ? <ul>{items.map(item => <li key={item.pointer}><code>{item.pointer}</code><pre>{JSON.stringify(item.rule, null, 2)}</pre></li>)}</ul> : <p>未声明相关规则</p>
}
export function ContractWorkspace({ view }: { view: PortView }) {
  const [section, select] = useState<Section>('structure')
  const [filter, setFilter] = useState('')
  const [draft, setDraft] = useState(() => JSON.stringify(view.contract, null, 2))
  const [changes, setChanges] = useState<Change[] | undefined>()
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
    {section === 'review' && <><p>本地草稿，不保存、不发布。尚未通过标准校验。</p><label>候选 JSON<textarea rows={18} style={{ width: '100%' }} value={draft} onChange={e => { setDraft(e.target.value); setChanges(undefined); setAccepted(false); setError('') }} /></label>
      <button onClick={() => { try { setChanges(candidateDiff(view.contract, JSON.parse(draft))); setError(''); setAccepted(false) } catch (e) { setChanges(undefined); setError(e instanceof Error ? e.message : 'INVALID_CANDIDATE') } }}>比较候选</button>
      {error && <p role="alert">{error}</p>}
      {changes && <><p>{changes.length} 项结构差异</p><ul>{changes.map(change => <li key={change.path}><code>{change.path}</code> · {change.kind}<pre>{JSON.stringify({ before: change.before, after: change.after }, null, 2)}</pre></li>)}</ul><button onClick={() => setAccepted(true)}>接受为本地候选</button></>}
      {accepted && <p role="status">候选已在本地接受，尚未提交 Host。</p>}
      <button onClick={() => { setDraft(JSON.stringify(view.contract, null, 2)); setChanges(undefined); setAccepted(false); setError('') }}>恢复基线</button></>}
  </section>
}
