import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Input, JsonTree, DiffBlock, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { applyFieldOperation, fieldParents, fieldValues, projectDraft, type FieldOperation } from './field-editor.ts'
import { SchemaFieldForm } from './SchemaFieldForm.tsx'
import { EmbeddedContractEditor } from './EmbeddedContractEditor.tsx'
import { editorEndpoint } from './editor-endpoint.ts'
import { lifecycleProjection } from './lifecycle-projection.ts'
import { LifecyclePanel, lifecycleViews, type LifecycleView } from './LifecyclePanel.tsx'
import {NativeWorkspaceTools} from './NativeWorkspaceTools.tsx'
import { DeclaredRelations } from './DeclaredRelations.tsx'
import { canLocatePublishedField } from './relation-projection.ts'
import { candidateDiff, inspectContract, type Change, type PortView, type RuleView } from './contract-view.ts'
import { createEditHistory, editDocument, undoDocument, redoDocument, resetDocument } from './edit-history.ts'
import type { WorkSuggestion } from './work-navigation.ts'
import { CandidateHistory } from './CandidateHistory.tsx'
import { verifyRecoveredCandidate } from './candidate-recovery.ts'
import {candidateWorkspaceState,type SavedCandidateCheckpoint} from './candidate-work-state.ts'
import { prepareCandidateSave, matchesReceipt } from './candidate-save.ts'
import type { CandidateResult, PortRequest, CandidateRevisionResult, SaveCandidateRequest, SaveCandidateResult, CandidateRecoveryResult, CandidateListResult, CandidateSummary } from '../types.ts'
type DesignSection = 'structure' | 'quality' | 'sla' | 'context' | 'native'
type Section = DesignSection | 'review' | Exclude<LifecycleView,'design'>
const labels: Record<DesignSection,string> = {structure:'结构与语义',quality:'质量规则',sla:'服务等级',context:'Context',native:'原生文档'}
function lifecycleOf(section:Section):LifecycleView {
  if(section==='review')return 'evolution'
  if(section==='overview'||section==='relations'||section==='verification'||section==='evolution'||section==='consumption')return section
  return 'design'
}
const treeLabels = {copyValue:'复制值',copyJson:'复制 JSON',copyPath:'复制路径',copyPrettyJson:'复制格式化 JSON',copyCompactJson:'复制紧凑 JSON',copied:'已复制',copyFailed:'复制失败',collapseNode:'折叠',expandNode:'展开',copyButtonTitle:(action:string)=>action}
const diffLabels = {codeLabel:'差异',wrapLabel:'自动换行',unwrapLabel:'取消换行',copy:'复制',copied:'已复制',collapseAria:'折叠差异',expandAria:(hidden:number)=>'展开 '+hidden+' 行',collapse:'折叠',expand:(hidden:number)=>'展开 '+hidden+' 行'}
function Rules({ items }: { items: RuleView[] }) {
  return items.length ? <ul>{items.map(item => <li key={item.pointer}><code>{item.pointer}</code><JsonTree data={{rule:item.rule}} label="规则内容" labels={treeLabels}/></li>)}</ul> : <p>未声明相关规则</p>
}
export function ContractWorkspace({ view, port, validate, revision, save, recover, navigationField, navigationRevision, workspaceTools, focusSuggestion, quoteForAI, listCandidates, workScope, initialSuggestion, tabVisible, onLeaveState, projectDockViews, onLifecycleState }: {
  view: PortView; port: PortRequest
  navigationField?: string; navigationRevision: number
  workspaceTools?: Parameters<typeof NativeWorkspaceTools>[0]
  workScope?: ReactNode
  focusSuggestion?: WorkSuggestion
  initialSuggestion?: WorkSuggestion
  tabVisible: boolean
  onLeaveState?: (blocked:boolean,pending:boolean)=>void
  projectDockViews?: {open:(kind:'relations'|'evidence')=>void}
  onLifecycleState?: (state:ReturnType<typeof lifecycleProjection>)=>void
  quoteForAI?: (pointer?:string)=>boolean
  listCandidates?: (signal:AbortSignal)=>Promise<CandidateListResult>
  validate: (json: string, signal: AbortSignal) => Promise<CandidateResult>
  revision: (signal: AbortSignal) => Promise<CandidateRevisionResult>
  save: (request: SaveCandidateRequest, signal: AbortSignal) => Promise<SaveCandidateResult>
  recover: (id: string, signal: AbortSignal) => Promise<CandidateRecoveryResult>
}) {
  const [section, select] = useState<Section>(()=>initialSuggestion?.section??'overview')
  const [filter, setFilter] = useState('')
  const [fieldEdit, setFieldEdit] = useState<{observed:string; operation:FieldOperation}>()
  const [history, setHistory] = useState(() => createEditHistory(JSON.stringify(view.contract, null, 2)))
  const draft = history.present
  const [editorSession,setEditorSession]=useState<{url:string;observed:string}>()
  const [newParent,setNewParent]=useState('')
  const [navigationSuggestion, setNavigationSuggestion] = useState<string>()
  const [workSuggestion,setWorkSuggestion]=useState<WorkSuggestion>()
  const consumedFocus=useRef(new Set<string>(initialSuggestion?[initialSuggestion.id]:[]))
  const [quoteStatus,setQuoteStatus]=useState('')
  const [focusedField, setFocusedField] = useState<string>()
  const [focusRevision,setFocusRevision]=useState(0)
  const focusedRow = useRef<HTMLTableRowElement | null>(null)
  useEffect(() => { setNavigationSuggestion(navigationField) }, [navigationRevision, navigationField])
  useEffect(()=>{setWorkSuggestion(focusSuggestion&&!consumedFocus.current.has(focusSuggestion.id)?focusSuggestion:undefined)},[navigationRevision,focusSuggestion?.id,focusSuggestion?.section,focusSuggestion?.pointer])
  const handledFocusRevision=useRef(0)
  const [changes, setChanges] = useState<Change[] | undefined>()
  const [validation, setValidation] = useState<CandidateResult>()
  const [observedRevision, setObservedRevision] = useState<number>()
  const [saving, setSaving] = useState(false)
  const [checkpoint,setCheckpoint]=useState<SavedCandidateCheckpoint>()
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
    if (savePending.current || !unsaved) return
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
      if (result.status==='CANDIDATE' && matchesReceipt(request, result)) {
        setCheckpoint({id:result.id,contentHash:result.contentHash,documentJson:request.documentJson})
        setRecoveryId(result.id)
        command.current=undefined
        setAccepted(false)
      } else setSaveError('保存结果未确认。可使用同一命令重试；不得自动重新基线化。')
    } catch {
      if (!controller.signal.aborted) setSaveError('保存结果未知，请使用同一命令重试。')
    } finally {
      if (savePending.current === controller) { savePending.current = undefined; setSaving(false) }
    }
  }
  async function restoreCandidate(selected?:CandidateSummary) {
    const id=selected?.id??recoveryId.trim()
    if (command.current || saving || checking || fieldEdit || editorSession || recoveryPending.current || !id) return
    if (unsaved) { setSaveError('请先保留或恢复当前草稿，避免覆盖未保存编辑。'); return }
    const controller = new AbortController()
    recoveryPending.current = controller
    setRecovering(true)
    setSaveError('')
    try {
      const result = await recover(id, controller.signal)
      if(selected&&(result.status!=='available'||result.contentHash!==selected.contentHash)){if(!controller.signal.aborted)setSaveError('候选清单已失效，请刷新后重试。');return}
      const restored = await verifyRecoveredCandidate(result, port, id, view.contractRef.contentHash, view.contract,selected)
      if (controller.signal.aborted || recoveryPending.current !== controller) return
      if (!restored || result.status!=='available') { setSaveError('候选不可用或基线不匹配'); return }
      resetValidation()
      setFieldEdit(undefined)
      setHistory(h => editDocument(resetDocument(h), restored))
      setChanges(candidateDiff(view.contract, JSON.parse(restored)))
      setAccepted(false)
      setCheckpoint({id,contentHash:result.contentHash,documentJson:restored})
      setRecoveryId(id)
      select('review')
    } catch { if (!controller.signal.aborted) setSaveError('候选恢复失败') }
    finally {
      if (recoveryPending.current === controller) { recoveryPending.current = undefined; setRecovering(false) }
    }
  }
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState('')
  const editLocked = saving || recovering || command.current !== undefined
  const workState=useMemo(()=>candidateWorkspaceState(history,checkpoint),[history,checkpoint])
  const unsaved=workState.kind==='editing'
  const lifecycle=useMemo(()=>lifecycleProjection(view,workState,validation),[view,workState,validation])
  useEffect(()=>{onLifecycleState?.(lifecycle)},[onLifecycleState,lifecycle])
  const leavingBlocked=unsaved||editLocked||checking||!!fieldEdit||!!editorSession
  const leavingPending=saving||recovering||checking
  useEffect(()=>{onLeaveState?.(leavingBlocked,leavingPending)},[onLeaveState,leavingBlocked,leavingPending])
  const workingLabel={baseline:'发布基线',saved:'已保存项目候选',editing:'未保存候选修改'}[workState.kind]
  const activeLifecycle=lifecycleOf(section)
  function openLifecycle(target:LifecycleView){
    if(projectDockViews&&(target==='relations'||target==='verification')){projectDockViews.open(target==='relations'?'relations':'evidence');return}
    if(target!==activeLifecycle||section==='review')select(target==='design'?'structure':target)
  }
  const configuredEditor=editorEndpoint(view.editorUrl,window.location.origin)
  function changeDraft(next: string) {
    if (editLocked) return
    setFieldEdit(undefined)
    resetValidation()
    setHistory(h => editDocument(h, next))
    setChanges(undefined)
    setAccepted(false)
    setError('')
  }
  function stepEdit(direction: 'undo' | 'redo') {
    if (editLocked) return
    setFieldEdit(undefined)
    resetValidation()
    setHistory(h => direction === 'undo' ? undoDocument(h) : redoDocument(h))
    setChanges(undefined)
    setAccepted(false)
    setError('')
  }
  function revealField(pointer: string) {
    // A native navigation hint cannot interrupt editing or mutate a document.
    if (!canNavigate(pointer)) return
    setFilter('')
    setFocusedField(pointer)
    setFocusRevision(n=>n+1)
    select('structure')
    setNavigationSuggestion(undefined)
  }
  const projected = useMemo(() => projectDraft(view.contract,draft),[view.contract,draft])
  const { fields, quality, sla } = useMemo(() => inspectContract(projected ?? view.contract), [projected,view.contract])
  const safeFocusedField=focusedField&&canLocatePublishedField(view.contract,projected,focusedField)?focusedField:undefined
  useEffect(()=>{
    if(focusedField&&!safeFocusedField)setFocusedField(undefined)
  },[focusedField,safeFocusedField])
  useEffect(()=>{
    if(handledFocusRevision.current===focusRevision)return
    handledFocusRevision.current=focusRevision
    if(tabVisible&&section==='structure'&&safeFocusedField){
      focusedRow.current?.scrollIntoView({block:'nearest'})
      focusedRow.current?.focus()
    }
  },[focusRevision,section,safeFocusedField,tabVisible])
  function canNavigate(pointer:string) { return tabVisible && !editorSession && !fieldEdit && !checking && !editLocked && canLocatePublishedField(view.contract,projected,pointer) }
  function dismissWorkSuggestion(){
    if(workSuggestion){
      if(consumedFocus.current.size>=128)consumedFocus.current.clear()
      consumedFocus.current.add(workSuggestion.id)
    }
    setWorkSuggestion(undefined)
  }
  function acceptWorkSuggestion(){
    if(!tabVisible||!workSuggestion||editorSession||fieldEdit||checking||editLocked)return
    if(workSuggestion.pointer!==undefined){if(!canNavigate(workSuggestion.pointer))return;revealField(workSuggestion.pointer)}
    else select(workSuggestion.section)
    dismissWorkSuggestion()
  }
  function quoteObject(pointer?:string){
    if(!tabVisible||!quoteForAI)return
    if(pointer!==undefined&&!canNavigate(pointer)){setQuoteStatus('当前字段与发布基线的定位不一致，未引用到 AI 会话。');return}
    setQuoteStatus(quoteForAI(pointer)?'已将发布引用加入当前 AI 会话草稿；尚未发送。':'当前会话无法接收引用，请先完成正在进行的人工操作或恢复会话。')
  }
  function saveField() {
    if (!fieldEdit || editLocked) return
    try {
      changeDraft(applyFieldOperation(view.contract,draft,fieldEdit.observed,fieldEdit.operation))
      setFieldEdit(undefined)
    } catch (cause) { setError(cause instanceof Error?cause.message:'字段操作失败') }
  }
  if(editorSession)return <section aria-label="契约设计工作区" style={{padding:12,overflow:'auto',height:'100%'}}>{workScope}<h2 style={{margin:'0 0 10px'}}>{view.productName} / {view.contractRef.id}</h2><EmbeddedContractEditor url={editorSession.url} base={view.contract} observed={editorSession.observed} current={draft} onClose={()=>setEditorSession(undefined)} onApply={next=>{if(draft!==editorSession.observed||editLocked)return;changeDraft(next);setEditorSession(undefined);select('review');setChanges(candidateDiff(view.contract,JSON.parse(next)))}}/></section>
  const visible = fields.filter(x => [x.name, x.object, String(x.field.description ?? '')].some(s => s.toLowerCase().includes(filter.toLowerCase())))
  return <section aria-label="授权端口契约" style={{ overflow: 'auto', padding: 12, height: '100%' }}>
    {workScope}
    <header style={{display:'grid',gap:8,marginBottom:12}}><div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>{!projectDockViews&&<Tag tone="neutral">Contract Studio</Tag>}<Tag tone={unsaved?'warning':'neutral'}>{workingLabel}</Tag></div><h2 style={{margin:0}}>{view.productName} / {view.port.id}</h2><div>{view.contractRef.id} · {view.contractRef.version}</div><small>已发布元数据 · 不授予数据访问权限</small></header>
    <nav aria-label="契约生命周期视图" style={{display:'flex',gap:4,flexWrap:'wrap',marginBottom:12}}>{lifecycleViews.map(item=><Button key={item.id} size="sm" variant={activeLifecycle===item.id?'outline':'ghost'} aria-pressed={activeLifecycle===item.id} disabled={!!fieldEdit&&activeLifecycle!==item.id} onClick={()=>openLifecycle(item.id)}>{item.label}</Button>)}</nav>
    {activeLifecycle==='design'&&<nav aria-label="契约设计视图" style={{display:'flex',gap:4,flexWrap:'wrap',marginBottom:10}}>{(Object.keys(labels) as DesignSection[]).map(key=><Button size="sm" variant={section===key?'outline':'ghost'} key={key} aria-pressed={section===key} disabled={!!fieldEdit&&section!==key} onClick={()=>select(key)}>{labels[key]}</Button>)}</nav>}
    <div aria-label="编辑工作流" style={{display:'flex',gap:6,alignItems:'center',flexWrap:'wrap',marginBottom:12}}>
      {(!projectDockViews||section!=='overview')&&<><Tag tone="neutral">{fields.length} 字段</Tag><Tag tone="neutral">{quality.length} 质量规则</Tag><Tag tone="neutral">{sla.length} SLA</Tag></>}
      <Button size="sm" disabled={editLocked || !!fieldEdit || !history.past.length} onClick={()=>stepEdit('undo')}>撤销</Button><Button size="sm" disabled={editLocked || !!fieldEdit || !history.future.length} onClick={()=>stepEdit('redo')}>重做</Button>
      <Button size="sm" variant="primary" disabled={fieldEdit!==undefined} onClick={()=>select('review')}>审阅候选</Button>
    </div>
    {workspaceTools&&<NativeWorkspaceTools {...workspaceTools} openRelations={placement=>{const opened=workspaceTools.openRelations(placement);if(opened&&placement==='adjacent'&&section==='relations')select('structure');return opened}}/>}
    {quoteForAI&&<div style={{display:'flex',gap:6,alignItems:'center',flexWrap:'wrap',marginBottom:8}}><Button size="sm" variant="outline" onClick={()=>quoteObject()}>引用契约到 AI 会话</Button>{safeFocusedField&&canNavigate(safeFocusedField)&&<Button size="sm" variant="outline" onClick={()=>quoteObject(safeFocusedField)}>引用当前字段到 AI 会话</Button>}{quoteStatus&&<small role="status">{quoteStatus}</small>}</div>}
    {workSuggestion&&<div role="status" style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:12}}><span>{unsaved?'保留当前草稿，收到工作区定位建议：':projectDockViews?'工作区定位建议：':'AI 调查定位建议：'}{workSuggestion.pointer??(workSuggestion.section==='review'?'候选审阅':workSuggestion.section==='relations'?'声明关系':labels[workSuggestion.section])}</span><Button size="sm" disabled={!!fieldEdit||checking||editLocked||(workSuggestion.pointer!==undefined&&!canNavigate(workSuggestion.pointer))} onClick={acceptWorkSuggestion}>查看建议位置</Button><Button size="sm" variant="ghost" onClick={dismissWorkSuggestion}>忽略</Button></div>}
    {(section==='overview'||section==='verification'||section==='evolution'||section==='consumption')&&<LifecyclePanel section={section} state={lifecycle} onDesign={()=>select('structure')} onReview={()=>select('review')} onVerification={()=>openLifecycle('verification')}/>}
    {listCandidates&&(section==='evolution'||section==='review')&&<CandidateHistory port={port} baseHash={view.contractRef.contentHash} load={listCandidates} blocked={unsaved||editLocked||checking||!!fieldEdit} refreshKey={checkpoint?.id??''} onRestore={candidate=>{void restoreCandidate(candidate)}}/>}
    {section==='evolution'&&saveError&&<p role="alert">{saveError}</p>}
    {section==='review'&&<div style={{marginBottom:8}}><Button size="sm" variant="ghost" onClick={()=>select('evolution')}>返回版本演进</Button></div>}
    {!projected && <p role="alert">当前 JSON 无效或身份发生变化。仅显示发布基线；请在候选审阅中修复。</p>}
    {section==='structure' && error && <p role="alert">{error}</p>}
    {navigationSuggestion && <div role="status" style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
      <span>{unsaved ? '有未保存编辑，定位建议已保留。' : '收到字段定位建议。'}</span>
      <Button type="button" disabled={!canNavigate(navigationSuggestion)} onClick={() => revealField(navigationSuggestion)}>查看目标字段</Button>
      <Button type="button" onClick={() => setNavigationSuggestion(undefined)}>忽略</Button>
    </div>}
    {section === 'structure' && <>
      {configuredEditor&&view.contract.apiVersion==='v3.2.0'&&<div style={{marginBottom:12}}><Button variant="primary" disabled={editLocked||checking||!!fieldEdit||!projected} onClick={()=>setEditorSession({url:configuredEditor.href,observed:draft})}>打开专业契约编辑器</Button><small style={{display:'block'}}>Form / Diagram / YAML · 返回候选后由 DataOS 审阅和校验</small></div>}
      <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginBottom:10}}>
        <Input aria-label="查找字段" placeholder="搜索对象、字段、业务描述" value={filter} onChange={e=>setFilter(e.target.value)}/>
        <label>新增字段到 <select value={newParent} disabled={editLocked||!projected||!!fieldEdit} onChange={e=>setNewParent(e.currentTarget.value)}><option value="">选择对象</option>{fieldParents(projected??view.contract).map(p=><option key={p.pointer} value={p.pointer}>{p.label}</option>)}</select></label>
        <Button size="sm" variant="outline" disabled={editLocked||!projected||!!fieldEdit||!newParent||!fieldParents(projected??view.contract).some(p=>p.pointer===newParent)} onClick={()=>{setError('');setFieldEdit({observed:draft,operation:{kind:'add',pointer:newParent,values:fieldValues({})}})}}>新增字段</Button>
      </div>
      {fieldEdit&&<SchemaFieldForm operation={fieldEdit.operation} onChange={operation=>setFieldEdit(old=>old?{...old,operation}:old)} onApply={saveField} onCancel={()=>{setFieldEdit(undefined);setError('')}}/>}
      <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr><th>对象 / 字段</th><th>逻辑类型</th><th>业务语义</th><th>操作</th></tr></thead><tbody>{visible.map(x=><tr key={x.pointer} ref={x.pointer===safeFocusedField?focusedRow:undefined} tabIndex={-1} data-focused={x.pointer===safeFocusedField} style={x.pointer===safeFocusedField?{outline:'2px solid currentColor',outlineOffset:-2}:undefined}>
        <td style={{paddingInlineStart:8+x.depth*16}}>{x.object} / {canNavigate(x.pointer)?<Button size="sm" variant="ghost" aria-label={'定位字段 '+x.name} aria-pressed={x.pointer===safeFocusedField} onClick={()=>revealField(x.pointer)}>{x.name}</Button>:<strong>{x.name}</strong>}</td><td>{String(x.field.logicalType??'—')}</td><td><div>{String(x.field.businessName??x.field.description??'—')}</div>{x.field.required===true&&<Tag>必填</Tag>}{x.field.unique===true&&<Tag>唯一</Tag>}</td>
        <td><div style={{display:'flex',gap:4,flexWrap:'wrap'}}><Button size="sm" disabled={editLocked||!projected||!!fieldEdit} aria-label={'编辑 '+x.name} onClick={()=>{setError('');setFieldEdit({observed:draft,operation:{kind:'edit',pointer:x.pointer,values:fieldValues(x.field)}})}}>编辑</Button><Button size="sm" disabled={editLocked||!projected||!!fieldEdit} aria-label={'删除 '+x.name} onClick={()=>{setError('');setFieldEdit({observed:draft,operation:{kind:'remove',pointer:x.pointer}})}}>删除</Button></div></td>
      </tr>)}</tbody></table></div>{!visible.length&&<p>无匹配字段</p>}
    </>}
    {section === 'relations' && <DeclaredRelations port={port} view={view} canLocate={canNavigate} onLocate={revealField}/>}
    {section === 'quality' && <Rules items={quality} />}
    {section === 'sla' && <Rules items={sla} />}
    {section === 'context' && <section aria-label="契约上下文" style={{display:'grid',gap:8}}><strong>契约声明上下文</strong><small>发布引用：{view.contractRef.id} · {view.contractRef.version} · {view.contractRef.contentHash}</small><small>{projected?'显示当前工作副本中的声明。':'工作副本无法解析，仅显示发布声明。'} 声明不代表 AI 已检索或使用这些内容。</small><JsonTree data={{context:(projected??view.contract).context??null}} label="Context" labels={treeLabels}/><strong>AI 实际使用的上下文</strong><small>当前接口未提供检索来源或使用证据，不推断 AI 已使用的知识。</small></section>}
    {section === 'native' && <JsonTree data={projected??view.contract} label="完整契约文档" labels={treeLabels}/>}
    {section === 'review' && <><label>已保存候选 ID<Input disabled={recovering || saving} value={recoveryId} onChange={e => setRecoveryId(e.target.value)} /></label><Button disabled={unsaved || recovering || saving || checking || command.current !== undefined || !recoveryId.trim()} onClick={() => void restoreCandidate()}>{recovering ? '恢复中…' : '恢复已保存候选'}</Button><p>候选仅保存到当前项目，不发布。结构校验不代表业务审核或变更授权。</p><label>候选 JSON<textarea disabled={recovering || saving || command.current !== undefined} rows={18} style={{ width: '100%' }} value={draft} onChange={e => changeDraft(e.target.value)} /></label>
      <div aria-label="编辑历史" style={{display:'flex',gap:8,alignItems:'center'}}>
        <Button type="button" disabled={editLocked || !history.past.length} onClick={() => stepEdit('undo')}>撤销</Button>
        <Button type="button" disabled={editLocked || !history.future.length} onClick={() => stepEdit('redo')}>重做</Button>
        <span>{workingLabel}</span>
      </div>
      <Button disabled={saving || recovering || command.current !== undefined} onClick={() => { try { setChanges(candidateDiff(view.contract, JSON.parse(draft))); setError(''); setAccepted(false) } catch (e) { setChanges(undefined); setError(e instanceof Error ? e.message : 'INVALID_CANDIDATE') } }}>比较候选</Button>
      {error && <p role="alert">{error}</p>}
      {changes && <><p>{changes.length} 项结构差异</p><DiffBlock labels={diffLabels} diffs={changes.map(change=>({path:change.path,oldText:change.kind==='add'?null:JSON.stringify(change.before,null,2)??'',newText:change.kind==='remove'?'':JSON.stringify(change.after,null,2)??''}))}/><Button disabled={checking || saving || recovering || command.current !== undefined} onClick={() => void checkCandidate()}>{checking ? '校验中…' : 'Host 标准校验'}</Button><Button disabled={!unsaved || checking || saving || command.current !== undefined || validation?.status !== 'valid'} onClick={() => setAccepted(true)}>接受为本地候选</Button></>}
      {validation?.status === 'valid' && <p role="status">标准结构校验通过 · {validation.candidateHash}</p>}
      {validation?.status === 'invalid' && <div role="alert">{validation.code}<ul>{validation.issues.map((issue, i) => <li key={i}>{issue.path || '/'} · {issue.keyword}</li>)}</ul></div>}
      {validation?.status === 'unavailable' && <p role="alert">基线或授权不可用，请重新打开资源。</p>}
      {accepted && <><p role="status">已接受本地候选，可保存项目变更工件。</p><Button disabled={saving || !unsaved} onClick={() => void persistCandidate()}>{saving ? '保存中…' : saveError ? '重试同一保存命令' : '保存项目候选'}</Button></>}
      {saveError && <p role="alert">{saveError}</p>}
      {workState.kind==='saved' && <p role="status">已保存项目候选 {workState.candidate.id} · {workState.candidate.contentHash} · 未发布</p>}
      {unsaved&&checkpoint&&<Button disabled={editLocked} onClick={()=>{changeDraft(checkpoint.documentJson);setSaveError('')}}>恢复已保存版本</Button>}
      <Button disabled={editLocked} onClick={() => { setFieldEdit(undefined); setCheckpoint(undefined); setRecoveryId(''); setSaveError(''); resetValidation(); setHistory(h => resetDocument(h)); setChanges(undefined); setAccepted(false); setError('') }}>恢复基线</Button></>}
  </section>
}
