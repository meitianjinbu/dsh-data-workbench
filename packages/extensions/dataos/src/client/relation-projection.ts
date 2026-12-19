/** Layout-independent projection of an already authorized native port view.
 * It exposes declared relationships only; it never invents observed lineage,
 * knowledge graph assertions, or permissions. Future projections can reuse
 * these exact identity/evidence conventions without sharing their schemas.
 */
import type { PortRequest } from '../types.ts'
import { inspectContract, type PortView } from './contract-view.ts'
export interface RelationNode {
  id: string
  kind: 'product' | 'port' | 'contract' | 'field' | 'demand' | 'baseline' | 'component' | 'dependency' | 'developmentInput'
  label: string
  pointer?: string
}
export interface RelationEdge {
  id: string
  source: string
  target: string
  relation: 'EXPOSES' | 'BINDS' | 'DECLARES_FIELD' | 'SCOPES' | 'HANDS_OFF' | 'DEPENDS_ON' | 'HAS_INPUT'
  evidence: 'DECLARED'
}
const key = (...parts: string[]) => JSON.stringify(parts)
export function projectDeclaredPort(port: PortRequest, view: PortView): {nodes: RelationNode[]; edges: RelationEdge[]} {
  if (port.portId !== view.port.id) throw Error('PORT_SCOPE_MISMATCH')
  const product = key('product',port.productRef.domainId,port.productRef.id,port.productRef.version,port.productRef.contentHash)
  const endpoint = key('port',product,port.portId,port.releaseHash)
  const contract = key('contract',endpoint,view.contractRef.id,view.contractRef.version,view.contractRef.contentHash)
  const nodes: RelationNode[] = [
    {id:product,kind:'product',label:view.productName},
    {id:endpoint,kind:'port',label:view.port.id},
    {id:contract,kind:'contract',label:view.contractRef.id+' · '+view.contractRef.version},
  ]
  const edges: RelationEdge[] = []
  const link = (source:string,target:string,relation:RelationEdge['relation']) => edges.push({id:key(source,target,relation),source,target,relation,evidence:'DECLARED'})
  link(product,endpoint,'EXPOSES')
  link(endpoint,contract,'BINDS')
  for (const field of inspectContract(view.contract).fields) {
    const id=key('field',contract,field.pointer)
    nodes.push({id,kind:'field',label:field.object+' / '+field.name,pointer:field.pointer})
    link(contract,id,'DECLARES_FIELD')
  }
  return {nodes,edges}
}

/** A published pointer is safe to reuse only while the full field address
 * topology of the draft remains unchanged. Descriptions and rules may change. */
export function canLocatePublishedField(base: PortView['contract'], draft: PortView['contract'] | undefined, pointer: string): boolean {
  if (!draft) return false
  const a=inspectContract(base).fields, b=inspectContract(draft).fields
  if (a.length!==b.length || !a.some(field=>field.pointer===pointer)) return false
  return a.every((field,i)=>{
    const current=b[i]
    return current!==undefined && field.pointer===current.pointer && field.object===current.object && field.name===current.name
  })
}

export function filterDeclaredFields(nodes: readonly RelationNode[], query: string): RelationNode[] {
  const needle=query.trim().toLocaleLowerCase()
  return nodes.filter(node=>node.kind==='field' && (node.label.toLocaleLowerCase().includes(needle) || node.pointer?.toLocaleLowerCase().includes(needle)))
}
