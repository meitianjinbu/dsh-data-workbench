import {useEffect,useMemo,useRef,useState} from 'react'
import {ReactFlow,Background,Controls,MiniMap,Handle,Position,type Node,type Edge,type NodeProps,type ReactFlowInstance} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {layoutDeclaredGraph,relationNodeWidth,relationNodeHeight,preferredRelationDirection,type RelationDirection,type RelationPositions} from './relation-layout.ts'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {declaredTrace,declaredTraceSlice,type RelationGraph} from './declared-graph-slice.ts'
import type {RelationNode} from './relation-projection.ts'

const names:Record<RelationNode['kind'],string>={product:'数据产品',port:'消费端口',contract:'数据契约',field:'字段'}
type CanvasNode=Node<{object:RelationNode;highlighted:boolean;direction:RelationDirection},'declared'>
const nodeWidth=relationNodeWidth,nodeHeight=relationNodeHeight
const nodeAccent:Record<RelationNode['kind'],string>={product:'#315cd5',port:'#117c65',contract:'#8253b0',field:'#68778c'}
function ObjectNode({data,selected}:NodeProps<CanvasNode>){
 const {object,highlighted,direction}=data
 return <div style={{width:nodeWidth,height:nodeHeight,boxSizing:'border-box',padding:'9px 12px',display:'grid',gap:4,border:selected?'2px solid var(--dsw-alias-label-primary)':'1px solid var(--dsw-alias-border-l2)',borderInlineStart:'4px solid '+nodeAccent[object.kind],borderRadius:10,background:'var(--dsw-specific-input-major)',color:'var(--dsw-alias-label-primary)',opacity:highlighted||selected?1:.60,overflow:'hidden'}}>
  {object.kind!=='product'&&<Handle type="target" position={direction==='RIGHT'?Position.Left:Position.Top} isConnectable={false}/>}
  <small>{names[object.kind]}</small><strong title={object.label} style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:13}}>{object.label}</strong>
  {object.kind!=='field'&&<Handle type="source" position={direction==='RIGHT'?Position.Right:Position.Bottom} isConnectable={false}/>}
 </div>
}
const nodeTypes={declared:ObjectNode}
function initial(graph:RelationGraph,direction:RelationDirection){
 let f=0
 return graph.nodes.map(object=>({id:object.id,type:'declared' as const,data:{object,highlighted:true,direction},position:direction==='RIGHT'?{x:object.kind==='product'?0:object.kind==='port'?270:object.kind==='contract'?540:810,y:object.kind==='field'?f++*96:0}:{x:object.kind==='field'?f++*246:0,y:object.kind==='product'?0:object.kind==='port'?130:object.kind==='contract'?260:390},width:nodeWidth,height:nodeHeight,draggable:false,connectable:false,ariaLabel:names[object.kind]+' '+object.label}))
}
export function RelationCanvas({graph,canLocate,onLocate,workspace=false}:{
 graph:RelationGraph;canLocate:(pointer:string)=>boolean;onLocate:(pointer:string)=>void;workspace?:boolean
}){
 const [selected,setSelected]=useState<string>()
 const [traceOnly,setTraceOnly]=useState(false)
 const [manualDirection,setManualDirection]=useState<RelationDirection>()
 const [canvasSize,setCanvasSize]=useState({width:0,height:0})
 const canvasHost=useRef<HTMLDivElement|null>(null)
 const direction=preferredRelationDirection(canvasSize.width,manualDirection)
 const [retry,setRetry]=useState(0)
 const [layout,setLayout]=useState<{graph:RelationGraph;direction:RelationDirection;retry:number;positions?:RelationPositions;failed?:true}>()
 const current=graph.nodes.find(n=>n.id===selected)
 const activeGraph=useMemo(()=>traceOnly&&current?declaredTraceSlice(graph,current.id):graph,[graph,traceOnly,current])
 const settled=layout?.graph===activeGraph&&layout.direction===direction&&layout.retry===retry?layout:undefined
 const positions=settled?.positions
 const layoutState=settled?.failed?'failed':positions?'ready':'running'
 const [minimap,setMinimap]=useState(false)
 const instance=useRef<ReactFlowInstance<CanvasNode,Edge>|null>(null)
 const trace=useMemo(()=>declaredTrace(graph,current?.id),[graph,current?.id])
 const nodes:CanvasNode[]=useMemo(()=>initial(activeGraph,direction).map(node=>({...node,position:positions?.[node.id]??node.position,selected:node.id===current?.id,data:{...node.data,highlighted:!current||trace.nodes.has(node.id)}})),[activeGraph,direction,positions,current,trace])
 const edges:Edge[]=useMemo(()=>activeGraph.edges.map(edge=>({id:edge.id,source:edge.source,target:edge.target,label:edge.relation,animated:false,selectable:false,style:{stroke:trace.edges.has(edge.id)?'var(--dsw-alias-label-primary)':'var(--dsw-alias-label-tertiary)',strokeWidth:trace.edges.has(edge.id)?2:1,opacity:current&&!trace.edges.has(edge.id)?.25:1}})),[activeGraph,trace,current])
 // External ELK work is scoped to one visible graph and direction. A late
 // result from a previous object, filter or tab lifetime cannot replace it.
 useEffect(()=>{
  let live=true
  void layoutDeclaredGraph(activeGraph,direction).then(
   positions=>{if(live)setLayout({graph:activeGraph,direction,retry,positions})},
   ()=>{if(live)setLayout({graph:activeGraph,direction,retry,failed:true})},
  )
  return()=>{live=false}
 },[activeGraph,direction,retry])
 useEffect(()=>{
  if(!positions)return
  const frame=requestAnimationFrame(()=>{void instance.current?.fitView({padding:.18,duration:0})})
  return()=>cancelAnimationFrame(frame)
 },[positions,canvasSize.width,canvasSize.height])
 const controls=<div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
    <Button size="sm" variant="outline" aria-pressed={direction==='DOWN'} onClick={()=>setManualDirection(direction==='RIGHT'?'DOWN':'RIGHT')}>{direction==='RIGHT'?'纵向布局':'横向布局'}</Button>
    {manualDirection!==undefined&&<Button size="sm" variant="ghost" onClick={()=>setManualDirection(undefined)}>自动布局方向</Button>}
    {layoutState==='failed'&&<Button size="sm" variant="outline" onClick={()=>setRetry(v=>v+1)}>重试自动布局</Button>}
    <Button size="sm" variant="ghost" onClick={()=>void instance.current?.fitView({padding:.18,duration:180})}>适应画布</Button>
    <Button size="sm" variant="ghost" aria-pressed={minimap} onClick={()=>setMinimap(v=>!v)}>缩略图</Button>
    <Button size="sm" variant="outline" disabled={!current} aria-pressed={!!current&&traceOnly} onClick={()=>setTraceOnly(v=>!v)}>{traceOnly&&current?'显示全部声明':'仅当前声明路径'}</Button>
    <Button size="sm" variant="ghost" disabled={!current} onClick={()=>{setSelected(undefined);setTraceOnly(false)}}>清除选择</Button>
    <small role="status">{layoutState==='running'?'正在计算布局':layoutState==='failed'?'布局不可用，保留原布局':'声明关系 · 非运行血缘'}</small>
   </div>
 const pointer=current?.pointer
 useEffect(()=>{
  const host=canvasHost.current
  if(!host)return
  const measure=()=>{const {width,height}=host.getBoundingClientRect();if(width>0&&height>0)setCanvasSize(prev=>prev.width===width&&prev.height===height?prev:{width,height})}
  measure()
  if(typeof ResizeObserver==='undefined')return
  const observer=new ResizeObserver(measure);observer.observe(host)
  return()=>observer.disconnect()
 },[])
 return <section aria-label="声明关系画布" data-dataos-relation-direction={direction} style={{display:'flex',flexDirection:'column',gap:8,minWidth:0,...(workspace?{flex:'1 0 auto',minHeight:'min-content'}:{})}}>
   {!workspace&&controls}
   <div ref={canvasHost} style={{...(workspace?{flex:'1 0 280px',minHeight:280}:{height:460,minHeight:300}),width:'100%',minWidth:0,border:'1px solid var(--dsw-alias-border-l2)',borderRadius:10,overflow:'hidden'}}>
    <ReactFlow<CanvasNode,Edge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onInit={flow=>{instance.current=flow}} onNodeClick={(_,node)=>setSelected(node.id)} onSelectionChange={({nodes:selection})=>{if(selection.length===1)setSelected(selection[0]?.id)}} onPaneClick={()=>{setSelected(undefined);setTraceOnly(false)}} nodesDraggable={false} nodesConnectable={false} elementsSelectable multiSelectionKeyCode={null} deleteKeyCode={null} fitView minZoom={.15} maxZoom={2} proOptions={{hideAttribution:false}}>
     <Background/><Controls showInteractive={false}/>{minimap&&<MiniMap pannable zoomable/>}
    </ReactFlow>
   </div>
   {workspace&&controls}
   {current&&<div style={{display:'grid',gap:5,overflowWrap:'anywhere'}}><div><Tag>{names[current.kind]}</Tag></div><strong>{current.label}</strong><small>当前声明路径：{trace.nodes.size} 个对象 · {trace.edges.size} 条关系。实际消费影响尚无证据。</small>{pointer!==undefined&&<><code>{pointer}</code><div><Button size="sm" variant="primary" disabled={!canLocate(pointer)} onClick={()=>{if(canLocate(pointer))onLocate(pointer)}}>定位契约字段</Button></div></>}</div>}
 </section>
}
