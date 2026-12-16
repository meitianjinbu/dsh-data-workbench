import {useEffect,useMemo,useRef,useState} from 'react'
import {ReactFlow,Background,Controls,MiniMap,Handle,Position,type Node,type Edge,type NodeProps,type ReactFlowInstance} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import ELK from 'elkjs/lib/elk.bundled.js'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {declaredTrace,type RelationGraph} from './declared-graph-slice.ts'
import type {RelationNode} from './relation-projection.ts'

const names:Record<RelationNode['kind'],string>={product:'数据产品',port:'消费端口',contract:'数据契约',field:'字段'}
type CanvasNode=Node<{object:RelationNode;highlighted:boolean},'declared'>
const nodeWidth=216,nodeHeight=76
function ObjectNode({data,selected}:NodeProps<CanvasNode>){
 const {object,highlighted}=data
 return <div style={{width:nodeWidth,height:nodeHeight,boxSizing:'border-box',padding:'9px 12px',display:'grid',gap:4,border:selected?'2px solid var(--dsw-alias-label-primary)':'1px solid var(--dsw-alias-border-l2)',borderRadius:10,background:'var(--dsw-specific-input-major)',color:'var(--dsw-alias-label-primary)',opacity:highlighted||selected?1:.60,overflow:'hidden'}}>
  {object.kind!=='product'&&<Handle type="target" position={Position.Left} isConnectable={false}/>}
  <small>{names[object.kind]}</small><strong title={object.label} style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:13}}>{object.label}</strong>
  {object.kind!=='field'&&<Handle type="source" position={Position.Right} isConnectable={false}/>}
 </div>
}
const nodeTypes={declared:ObjectNode}
function initial(graph:RelationGraph){
 let f=0
 return graph.nodes.map(object=>({id:object.id,type:'declared' as const,data:{object,highlighted:true},position:{x:object.kind==='product'?0:object.kind==='port'?270:object.kind==='contract'?540:810,y:object.kind==='field'?f++*96:0},width:nodeWidth,height:nodeHeight,draggable:false,connectable:false,ariaLabel:names[object.kind]+' '+object.label}))
}
export function RelationCanvas({graph,canLocate,onLocate}:{
 graph:RelationGraph;canLocate:(pointer:string)=>boolean;onLocate:(pointer:string)=>void
}){
 const [selected,setSelected]=useState<string>()
 const [positions,setPositions]=useState<Record<string,{x:number;y:number}>>({})
 const [layoutState,setLayoutState]=useState<'ready'|'running'|'failed'>('ready')
 const [minimap,setMinimap]=useState(false)
 const instance=useRef<ReactFlowInstance<CanvasNode,Edge>|null>(null)
 const epoch=useRef(0)
 const activeGraph=useRef(graph)
 activeGraph.current=graph
 const current=graph.nodes.find(n=>n.id===selected)
 const trace=useMemo(()=>declaredTrace(graph,current?.id),[graph,current?.id])
 const nodes:CanvasNode[]=useMemo(()=>initial(graph).map(node=>({...node,position:positions[node.id]??node.position,selected:node.id===current?.id,data:{...node.data,highlighted:!current||trace.nodes.has(node.id)}})),[graph,positions,current,trace])
 const edges:Edge[]=useMemo(()=>graph.edges.map(edge=>({id:edge.id,source:edge.source,target:edge.target,label:edge.relation,animated:false,selectable:false,style:{stroke:trace.edges.has(edge.id)?'var(--dsw-alias-label-primary)':'var(--dsw-alias-label-tertiary)',strokeWidth:trace.edges.has(edge.id)?2:1,opacity:current&&!trace.edges.has(edge.id)?.25:1}})),[graph,trace,current])
 useEffect(()=>{epoch.current+=1;setPositions({});setLayoutState('ready');return()=>{epoch.current+=1}},[graph])
 async function layout(){
  const request=++epoch.current;const input=graph
  setLayoutState('running')
  try{
   const result=await new ELK().layout({id:'root',layoutOptions:{'elk.algorithm':'layered','elk.direction':'RIGHT','elk.spacing.nodeNode':'28','elk.layered.spacing.nodeNodeBetweenLayers':'72'},children:input.nodes.map(n=>({id:n.id,width:nodeWidth,height:nodeHeight})),edges:input.edges.map(e=>({id:e.id,sources:[e.source],targets:[e.target]}))})
   if(epoch.current!==request||activeGraph.current!==input)return
   const next:Record<string,{x:number;y:number}>={}
   for(const n of result.children??[]){if(typeof n.x!=='number'||typeof n.y!=='number'||!Number.isFinite(n.x)||!Number.isFinite(n.y))throw Error('invalid layout');next[n.id]={x:n.x,y:n.y}}
   if(Object.keys(next).length!==input.nodes.length)throw Error('incomplete layout')
   setPositions(next);setLayoutState('ready')
   requestAnimationFrame(()=>{if(epoch.current===request)void instance.current?.fitView({padding:.18,duration:180})})
  }catch{if(epoch.current===request)setLayoutState('failed')}
 }
 const pointer=current?.pointer
 return <section aria-label="声明关系画布" style={{display:'grid',gap:10,minWidth:0}}>
   <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
    <Button size="sm" variant="outline" disabled={layoutState==='running'} onClick={()=>void layout()}>自动布局</Button>
    <Button size="sm" variant="ghost" onClick={()=>void instance.current?.fitView({padding:.18,duration:180})}>适应画布</Button>
    <Button size="sm" variant="ghost" aria-pressed={minimap} onClick={()=>setMinimap(v=>!v)}>缩略图</Button>
    <Button size="sm" variant="ghost" disabled={!current} onClick={()=>setSelected(undefined)}>清除选择</Button>
    <small role="status">{layoutState==='running'?'正在计算布局':layoutState==='failed'?'布局不可用，保留原布局':'声明关系 · 非运行血缘'}</small>
   </div>
   <div style={{height:460,minHeight:300,width:'100%',minWidth:0,border:'1px solid var(--dsw-alias-border-l2)',borderRadius:10,overflow:'hidden'}}>
    <ReactFlow<CanvasNode,Edge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onInit={flow=>{instance.current=flow}} onNodeClick={(_,node)=>setSelected(node.id)} onSelectionChange={({nodes:selection})=>{if(selection.length===1)setSelected(selection[0]?.id)}} onPaneClick={()=>setSelected(undefined)} nodesDraggable={false} nodesConnectable={false} elementsSelectable multiSelectionKeyCode={null} deleteKeyCode={null} fitView minZoom={.15} maxZoom={2} proOptions={{hideAttribution:false}}>
     <Background/><Controls showInteractive={false}/>{minimap&&<MiniMap pannable zoomable/>}
    </ReactFlow>
   </div>
   {current&&<div style={{display:'grid',gap:5,overflowWrap:'anywhere'}}><div><Tag>{names[current.kind]}</Tag></div><strong>{current.label}</strong><small>高亮为当前声明路径；实际消费影响尚无证据。</small>{pointer!==undefined&&<><code>{pointer}</code><div><Button size="sm" variant="primary" disabled={!canLocate(pointer)} onClick={()=>{if(canLocate(pointer))onLocate(pointer)}}>定位契约字段</Button></div></>}</div>}
 </section>
}
