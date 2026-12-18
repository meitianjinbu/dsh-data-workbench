import type { RelationNode,RelationEdge } from './relation-projection.ts'

export interface RelationGraph {nodes:RelationNode[];edges:RelationEdge[]}
/** Limit the visible field branch without severing its exact published parent chain. */
export function declaredGraphSlice(graph:RelationGraph,fieldIds:readonly string[]):RelationGraph{
 const selected=new Set(fieldIds)
 const nodes=graph.nodes.filter(n=>n.kind!=='field'||selected.has(n.id))
 const ids=new Set(nodes.map(n=>n.id))
 return {nodes,edges:graph.edges.filter(e=>ids.has(e.source)&&ids.has(e.target))}
}
/** Ancestors and descendants of the selected object, not inferred impact. */
export function declaredTrace(graph:RelationGraph,selected:string|undefined){
 if(!selected||!graph.nodes.some(n=>n.id===selected))return {nodes:new Set<string>(),edges:new Set<string>()}
 const nodes=new Set([selected]),edges=new Set<string>()
 function walk(start:string,direction:'up'|'down'){
  const seen=new Set([start]),queue=[start]
  for(let i=0;i<queue.length;i++){
   const id=queue[i]
   for(const edge of graph.edges){
    const from=direction==='up'?edge.target:edge.source
    const to=direction==='up'?edge.source:edge.target
    if(from!==id)continue
    edges.add(edge.id);nodes.add(to)
    if(!seen.has(to)){seen.add(to);queue.push(to)}
   }
  }
 }
 walk(selected,'up');walk(selected,'down')
 return {nodes,edges}
}

/** Keep only the selected declaration's actual ancestor/descendant path. */
export function declaredTraceSlice(graph:RelationGraph,selected:string|undefined):RelationGraph{
 if(!selected||!graph.nodes.some(node=>node.id===selected))return graph
 const trace=declaredTrace(graph,selected)
 return {nodes:graph.nodes.filter(node=>trace.nodes.has(node.id)),edges:graph.edges.filter(edge=>trace.edges.has(edge.id))}
}
