/** Layout is a presentation projection of verified declarations, not runtime lineage. */
import ELK from 'elkjs/lib/elk.bundled.js'
import type {RelationGraph} from './declared-graph-slice.ts'
export type RelationDirection='RIGHT'|'DOWN'
export type RelationPositions=Record<string,{x:number;y:number}>
import {relationNodeWidth,relationNodeHeight} from './relation-geometry.ts'
export {relationNodeWidth,relationNodeHeight} from './relation-geometry.ts'
/** Use measured canvas room, not window width; explicit user choice wins. */
export function preferredRelationDirection(width:number,manual?:RelationDirection):RelationDirection{
 return manual??(Number.isFinite(width)&&width>0&&width<560?'DOWN':'RIGHT')
}
/** Reject malformed/partial layout rather than applying coordinates to a different object set. */
export function validatedPositions(graph:RelationGraph,children:readonly {id:string;x?:number;y?:number}[]):RelationPositions{
 const expected=new Set(graph.nodes.map(n=>n.id))
 const positions:RelationPositions=Object.create(null)
 for(const child of children){
  if(!expected.delete(child.id)||typeof child.x!=='number'||typeof child.y!=='number'||!Number.isFinite(child.x)||!Number.isFinite(child.y))throw Error('INVALID_RELATION_LAYOUT')
  positions[child.id]={x:child.x,y:child.y}
 }
 if(expected.size)throw Error('INCOMPLETE_RELATION_LAYOUT')
 return positions
}
/** @param graph - visible exact declaration slice.
 * @param direction - user-selected reading direction.
 * @returns finite coordinates for every visible object, with original identities.
 */
export async function layoutDeclaredGraph(graph:RelationGraph,direction:RelationDirection):Promise<RelationPositions>{
 const result=await new ELK().layout({id:'root',layoutOptions:{'elk.algorithm':'layered','elk.direction':direction,'elk.spacing.nodeNode':'28','elk.layered.spacing.nodeNodeBetweenLayers':'72'},children:graph.nodes.map(n=>({id:n.id,width:relationNodeWidth,height:relationNodeHeight})),edges:graph.edges.map(e=>({id:e.id,sources:[e.source],targets:[e.target]}))})
 return validatedPositions(graph,result.children??[])
}
