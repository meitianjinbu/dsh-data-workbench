import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {Button} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {CandidateListRequest,CandidateListResult,CandidateRecoveryRequest,CandidateRecoveryResult,CandidateRequest,CandidateResult,CandidateRevisionResult,ContractCatalog,PortFrame,PortRequest,SaveCandidateRequest,SaveCandidateResult} from '../types.ts'
import {catalogKey} from '../contract-catalog.ts'
import {decodePortView,type PortView} from './contract-view.ts'
import {ProjectContractDock} from './ProjectContractDock.tsx'
import css from './Workbench.module.css'
export interface ProjectContractTools{
 follow:(port:PortRequest,signal:AbortSignal,lost:()=>void)=>AsyncIterable<PortFrame>
 validate:(request:CandidateRequest,signal:AbortSignal)=>Promise<CandidateResult>
 revision:(request:PortRequest,signal:AbortSignal)=>Promise<CandidateRevisionResult>
 save:(request:SaveCandidateRequest,signal:AbortSignal)=>Promise<SaveCandidateResult>
 recover:(request:CandidateRecoveryRequest,signal:AbortSignal)=>Promise<CandidateRecoveryResult>
 listCandidates:(request:CandidateListRequest,signal:AbortSignal)=>Promise<CandidateListResult>
}
/** Independent project carrier: no Session, selected port read through the existing exact Host lease. */
export function ProjectContractStudio({catalog,tools,onClose,registerLeaveGuard}:{catalog:ContractCatalog;tools:ProjectContractTools;onClose:()=>void;registerLeaveGuard?:(guard:()=>boolean)=>()=>void}){
 const [selection,setSelection]=useState<string>()
 const [query,setQuery]=useState('')
 const [catalogOpen,setCatalogOpen]=useState(true)
 const [state,setState]=useState<{key:string;view:PortView|null}>()
 const blocked=useRef(false)
 const [busy,setBusy]=useState(false)
 const pending=useRef(false)
 const [operation,setOperation]=useState(false)
 const captureLeaveState=useCallback((value:boolean,inFlight:boolean)=>{blocked.current=value;pending.current=inFlight;setBusy(value);setOperation(inFlight)},[])
 const items=catalog.status==='available'?catalog.items:[]
 const selected=items.find(i=>catalogKey(i)===selection)
 const selectedKey=selected?catalogKey(selected):undefined
 const key=selectedKey===undefined?undefined:JSON.stringify([catalog.projectId,catalog.demandId,selectedKey])
 // JSON is a stable exact identity, independent of repeated authorized snapshots.
 const request=useMemo(()=>selected?.port,[key])
 const expected=useMemo(()=>selected?.contractRef,[key])
 useEffect(()=>{
  setState(undefined);captureLeaveState(false,false)
  if(!key||!request||!expected)return
  const controller=new AbortController()
  let generation=0
  function lost(){generation++;if(!controller.signal.aborted){captureLeaveState(false,false);setState({key:key!,view:null})}}
  void(async()=>{
   try{
    for await(const frame of tools.follow(request,controller.signal,lost)){
     if(controller.signal.aborted)return
     if(frame.status!=='available'){lost();return}
     const observed=++generation
     const view=await decodePortView(frame.viewJson,request)
     if(controller.signal.aborted||generation!==observed)continue
     if(!view||view.contractRef.id!==expected.id||view.contractRef.version!==expected.version||view.contractRef.contentHash!==expected.contentHash){lost();return}
     setState({key,view})
    }
   }catch{/* authority unavailable */}
   if(!controller.signal.aborted)lost()
  })()
  return()=>{generation++;controller.abort()}
 },[key,request,expected,tools,captureLeaveState])
 const canLeave=useCallback(()=>{
  if(pending.current)return false
  return !blocked.current||window.confirm('当前契约存在尚未保存的编辑。离开将放弃本地工作状态，是否继续？')
 },[])
 useEffect(()=>registerLeaveGuard?.(canLeave),[registerLeaveGuard,canLeave])
 useEffect(()=>{
  const guard=(event:BeforeUnloadEvent)=>{if(blocked.current){event.preventDefault();event.returnValue=''}}
  window.addEventListener('beforeunload',guard)
  return()=>window.removeEventListener('beforeunload',guard)
 },[])
 const visible=items.filter(item=>[item.name,item.port.productRef.id,item.port.portId,item.contractRef.id].some(x=>x.toLowerCase().includes(query.trim().toLowerCase())))
 const view=state?.key===key?state?.view:undefined
 return <section className={css.projectStudio} aria-label="项目契约工作区" data-dataos-carrier="contract-studio">
  <header className={css.studioHeader}><div><h2>契约工作室</h2><small>{catalog.projectId} / {catalog.demandId}</small></div><div className={css.studioHeaderActions}><Button variant="ghost" size="sm" aria-expanded={catalogOpen} onClick={()=>setCatalogOpen(v=>!v)}>{catalogOpen?'隐藏契约目录':'显示契约目录'}</Button><Button variant="outline" size="sm" disabled={operation} onClick={()=>{if(canLeave())onClose()}}>返回需求调查</Button></div></header>
  <div className={css.studioGrid} data-catalog={catalogOpen?'open':'closed'}>
   {catalogOpen&&<aside aria-label="可复用契约目录" className={css.studioCatalog}>
    <h3>可复用契约</h3>
    <input aria-label="筛选可复用契约" placeholder="搜索产品、端口" value={query} onChange={e=>setQuery(e.target.value)}/>
    {catalog.status==='unavailable'?<p role="status">契约目录不可用。</p>:!visible.length?<p role="status">没有匹配的授权契约。</p>:visible.map(item=><button key={catalogKey(item)} type="button" disabled={operation} aria-pressed={catalogKey(item)===selectedKey} className={css.studioPort} onClick={()=>{if(catalogKey(item)!==selectedKey&&canLeave()){setState(undefined);setSelection(catalogKey(item))}}}><strong>{item.name}</strong><span>{item.port.portId} · {item.contractRef.version}</span><small>{item.port.productRef.domainId}</small></button>)}
    {catalog.status==='available'&&catalog.hasMore&&<small>仅显示前 40 个授权端口。</small>}
   </aside>}
   <div className={css.studioDocument} aria-label="契约详情">
    {!selected?<div className={css.studioEmpty}><strong>选择一个已发布端口</strong><p>查看契约结构、依赖、质量与版本候选。</p></div>:view===undefined?<p role="status">正在读取并验证授权契约…</p>:!view?<p role="status">当前契约授权或完整性不可用。</p>:<ProjectContractDock key={key} scope={key!} view={view} port={selected.port}
      onLeaveState={captureLeaveState} revision={signal=>tools.revision(selected.port,signal)}
      validate={(documentJson,signal)=>tools.validate({port:selected.port,baseHash:view.contractRef.contentHash,documentJson},signal)}
      save={tools.save} recover={(id,signal)=>tools.recover({port:selected.port,id,baseHash:view.contractRef.contentHash},signal)}
      listCandidates={signal=>tools.listCandidates({port:selected.port,baseHash:view.contractRef.contentHash},signal)}/>}
   </div>
  </div>
  {busy&&<small role="status">有未保存编辑或正在进行的契约操作。</small>}
 </section>
}
