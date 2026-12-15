// Deterministic dependency checks; evidence identifies roots, not arbitrary downstream scope.
function graphOf(components){
 if(!Array.isArray(components)||!components.length)throw Error('INVALID_COMPONENTS')
 const graph=new Map()
 for(const c of components){
  if(!c||typeof c.id!=='string'||!c.id.trim()||graph.has(c.id))throw Error('INVALID_COMPONENTS')
  const deps=c.dependsOn===undefined?[]:c.dependsOn
  if(!Array.isArray(deps)||deps.some(x=>typeof x!=='string'||!x.trim())||new Set(deps).size!==deps.length)throw Error('INVALID_COMPONENTS')
  graph.set(c.id,[...deps])
 }
 const visiting=new Set(),visited=new Set()
 function visit(id){
  if(visiting.has(id))throw Error('CYCLIC_DEPENDENCY')
  if(visited.has(id))return
  if(!graph.has(id))throw Error('DANGLING_DEPENDENCY')
  visiting.add(id)
  for(const dep of graph.get(id))visit(dep)
  visiting.delete(id);visited.add(id)
 }
 for(const id of graph.keys())visit(id)
 return graph
}
export function affectedComponents(components,roots){
 const graph=graphOf(components)
 if(!Array.isArray(roots)||!roots.length||roots.some(id=>!graph.has(id)))throw Error('INVALID_IMPACT')
 const impacted=new Set(roots)
 let changed=true
 while(changed){
  changed=false
  for(const [id,deps] of graph)if(!impacted.has(id)&&deps.some(dep=>impacted.has(dep))){impacted.add(id);changed=true}
 }
 return [...graph.keys()].filter(id=>impacted.has(id))
}
export function unreadyDependencies(components,id,states){
 const graph=graphOf(components)
 if(!graph.has(id)||!Array.isArray(states))throw Error('INVALID_COMPONENTS')
 const ready=new Set(states.filter(x=>x?.status==='HANDED_OFF').map(x=>x.componentId))
 return graph.get(id).filter(dep=>!ready.has(dep))
}
