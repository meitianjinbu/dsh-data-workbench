import {useEffect,useMemo,useRef,useState} from 'react'
import {ReactFlow,Background,Controls,MiniMap,Handle,Position,type Node,type Edge,type NodeProps,type ReactFlowInstance} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {layoutDeclaredGraph,relationNodeWidth,relationNodeHeight,preferredRelationDirection,type RelationDirection,type RelationPositions} from './relation-layout.ts'
import {relationFocusViewport} from './relation-geometry.ts'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {declaredTrace,declaredTraceSlice,type RelationGraph} from './declared-graph-slice.ts'
import type {RelationNode} from './relation-projection.ts'

const names:Record<RelationNode['kind'],string>={product:'数据产品',port:'消费端口',contract:'数据契约',field:'字段',demand:'需求',baseline:'交付基线',component:'交付组件',dependency:'声明依赖',developmentInput:'交付输入'}
type CanvasNode=Node<{object:RelationNode;highlighted:boolean;direction:RelationDirection;incoming:boolean;outgoing:boolean},'declared'>
const nodeWidth=relationNodeWidth,nodeHeight=relationNodeHeight
const nodeAccent:Record<RelationNode['kind'],string>={product:'#315cd5',port:'#117c65',contract:'#8253b0',field:'#68778c',demand:'#315cd5',baseline:'#8253b0',component:'#117c65',dependency:'#68778c',developmentInput:'#227ba9'}
function ObjectNode({data,selected}:NodeProps<CanvasNode>){
 const {object,highlighted,direction,incoming,outgoing}=data
 return <div style={{width:nodeWidth,height:nodeHeight,boxSizing:'border-box',padding:'9px 12px',display:'grid',gap:4,border:selected?'2px solid var(--dsw-alias-label-primary)':'1px solid var(--dsw-alias-border-l2)',borderInlineStart:'4px solid '+nodeAccent[object.kind],borderRadius:10,background:'var(--dsw-specific-input-major)',color:'var(--dsw-alias-label-primary)',opacity:highlighted||selected?1:.60,overflow:'hidden'}}>
  {incoming&&<Handle type="target" position={direction==='RIGHT'?Position.Left:Position.Top} isConnectable={false}/>}
  <small>{names[object.kind]}</small><strong title={object.label} style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:13}}>{object.label}</strong>
  {outgoing&&<Handle type="source" position={direction==='RIGHT'?Position.Right:Position.Bottom} isConnectable={false}/>}
 </div>
}
const nodeTypes={declared:ObjectNode}
const ranks:Record<RelationNode['kind'],number>={product:0,port:1,contract:2,field:3,demand:0,baseline:1,component:2,dependency:3,developmentInput:3}
function initial(graph:RelationGraph,direction:RelationDirection){
 const lanes=new Map<number,number>(),sources=new Set(graph.edges.map(e=>e.source)),targets=new Set(graph.edges.map(e=>e.target))
 return graph.nodes.map(object=>{
  const rank=ranks[object.kind],lane=lanes.get(rank)??0;lanes.set(rank,lane+1)
  return {id:object.id,type:'declared' as const,data:{object,highlighted:true,direction,incoming:targets.has(object.id),outgoing:sources.has(object.id)},position:direction==='RIGHT'?{x:rank*270,y:lane*96}:{x:lane*246,y:rank*130},width:nodeWidth,height:nodeHeight,draggable:false,connectable:false,ariaLabel:names[object.kind]+' '+object.label}
 })
}
const professionalEdges:Record<string,string>={SCOPES:'归属',HANDS_OFF:'交接',DEPENDS_ON:'声明依赖',HAS_INPUT:'交付输入'}
export function RelationCanvas({graph,canLocate,onLocate,workspace=false,professional=false}:{
 graph:RelationGraph;canLocate:(pointer:string)=>boolean;onLocate:(pointer:string)=>void;workspace?:boolean;professional?:boolean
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
 const [reading,setReading]=useState(false)
 const instance=useRef<ReactFlowInstance<CanvasNode,Edge>|null>(null)
 const trace=useMemo(()=>declaredTrace(graph,current?.id),[graph,current?.id])
 const nodes:CanvasNode[]=useMemo(()=>initial(activeGraph,direction).map(node=>({...node,position:positions?.[node.id]??node.position,selected:node.id===current?.id,data:{...node.data,highlighted:!current||trace.nodes.has(node.id)}})),[activeGraph,direction,positions,current,trace])
 const edges:Edge[]=useMemo(()=>activeGraph.edges.map(edge=>({id:edge.id,source:edge.source,target:edge.target,label:professionalEdges[edge.relation]??edge.relation,animated:false,selectable:false,style:{stroke:trace.edges.has(edge.id)?'var(--dsw-alias-label-primary)':'var(--dsw-alias-label-tertiary)',strokeWidth:trace.edges.has(edge.id)?2:1,opacity:current&&!trace.edges.has(edge.id)?.25:1}})),[activeGraph,trace,current])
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
 const focusViewport=useMemo(()=>reading&&current&&positions?relationFocusViewport(positions,current.id,canvasSize.width,canvasSize.height):undefined,[reading,current,positions,canvasSize.width,canvasSize.height])
 useEffect(()=>{
  if(!positions)return
  const frame=requestAnimationFrame(()=>{
   if(focusViewport){void instance.current?.setCenter(focusViewport.x,focusViewport.y,{zoom:focusViewport.zoom,duration:0});return}
   void instance.current?.fitView({padding:.18,duration:0})
  })
  return()=>cancelAnimationFrame(frame)
 },[positions,canvasSize.width,canvasSize.height,focusViewport])
 const controls=<div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
    <Button size="sm" variant="outline" aria-pressed={direction==='DOWN'} onClick={()=>setManualDirection(direction==='RIGHT'?'DOWN':'RIGHT')}>{direction==='RIGHT'?'纵向布局':'横向布局'}</Button>
    {manualDirection!==undefined&&<Button size="sm" variant="ghost" onClick={()=>setManualDirection(undefined)}>自动布局方向</Button>}
    {layoutState==='failed'&&<Button size="sm" variant="outline" onClick={()=>setRetry(v=>v+1)}>重试自动布局</Button>}
    <Button size="sm" variant="ghost" onClick={()=>{setReading(false);void instance.current?.fitView({padding:.18,duration:0})}}>适应画布</Button>
    <Button size="sm" variant="outline" disabled={!current||!positions||!canvasSize.width||!canvasSize.height} aria-pressed={!!focusViewport} onClick={()=>{if(current&&positions){const target=relationFocusViewport(positions,current.id,canvasSize.width,canvasSize.height);if(target){setReading(true);void instance.current?.setCenter(target.x,target.y,{zoom:target.zoom,duration:0})}}}}>阅读选中对象</Button>
    <Button size="sm" variant="ghost" aria-pressed={minimap} onClick={()=>setMinimap(v=>!v)}>缩略图</Button>
    <Button size="sm" variant="outline" disabled={!current} aria-pressed={!!current&&traceOnly} onClick={()=>setTraceOnly(v=>!v)}>{traceOnly&&current?'显示全部声明':'仅当前声明路径'}</Button>
    <Button size="sm" variant="ghost" disabled={!current} onClick={()=>{setSelected(undefined);setTraceOnly(false);setReading(false)}}>清除选择</Button>
    <small role="status">{layoutState==='running'?'正在计算布局':layoutState==='failed'?'布局不可用，保留原布局':professional?'交付关系 · 非运行血缘':'声明关系 · 非运行血缘'}</small>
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
 return <section aria-label={professional?'交付关系画布':'声明关系画布'} data-dataos-relation-direction={direction} data-dataos-relation-viewport={focusViewport?'object':'overview'} style={{display:'flex',flexDirection:'column',gap:8,minWidth:0,...(professional?{height:'100%',minHeight:0,overflow:'hidden'}:workspace?{flex:'1 0 auto',minHeight:'min-content'}:{})}}>
   {(!workspace||professional)&&controls}
   <div ref={canvasHost} style={{...(professional?{flex:'1 1 0',minHeight:180}:workspace?{flex:'1 0 280px',minHeight:280}:{height:460,minHeight:300}),width:'100%',minWidth:0,border:'1px solid var(--dsw-alias-border-l2)',borderRadius:10,overflow:'hidden'}}>
    <ReactFlow<CanvasNode,Edge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onInit={flow=>{instance.current=flow}} onNodeClick={(_,node)=>setSelected(node.id)} onSelectionChange={({nodes:selection})=>{if(selection.length===1)setSelected(selection[0]?.id)}} onPaneClick={()=>{setSelected(undefined);setTraceOnly(false);setReading(false)}} nodesDraggable={false} nodesConnectable={false} elementsSelectable multiSelectionKeyCode={null} deleteKeyCode={null} fitView minZoom={.15} maxZoom={2} proOptions={{hideAttribution:false}}>
     <Background/><Controls showInteractive={false}/>{minimap&&<MiniMap pannable zoomable/>}
    </ReactFlow>
   </div>
   {workspace&&!professional&&controls}
   {focusViewport&&<small>对象阅读 · 拖动画布探索关系，或适应画布查看全图</small>}
   {current&&<div style={{display:'grid',gap:5,overflowWrap:'anywhere'}}><div><Tag>{names[current.kind]}</Tag></div><strong>{current.label}</strong><small>{professional?'当前交付路径':'当前声明路径'}：{trace.nodes.size} 个对象 · {trace.edges.size} 条关系。{professional?'依赖声明不代表访问权限或运行血缘。':'实际消费影响尚无证据。'}</small>{pointer!==undefined&&<><code>{pointer}</code><div><Button size="sm" variant="primary" disabled={!canLocate(pointer)} onClick={()=>{if(canLocate(pointer))onLocate(pointer)}}>{professional?'定位交付对象':'定位契约字段'}</Button></div></>}</div>}
 </section>
}
