// Read-only projection of the native ODCS document; pointers refer to the
// original document, not to positions in a filtered or sorted view.
export function inspectContract(document){
 const fields=[],quality=[],sla=[];
 function rules(node,path){
  for(const [i,rule] of (node.quality??[]).entries())quality.push({pointer:path+'/quality/'+i,rule});
 }
 function properties(items,path,depth,object){
  for(const [i,field] of (items??[]).entries()){
   const pointer=path+'/'+i;
   fields.push({name:field.name,pointer,depth,object,field});
   rules(field,pointer);
   properties(field.properties,pointer+'/properties',depth+1,object);
  }
 }
 for(const [i,object] of (document.schema??[]).entries()){
  const path='/schema/'+i;
  rules(object,path);
  properties(object.properties,path+'/properties',0,object.name);
 }
 for(const [i,rule] of (document.slaProperties??[]).entries())sla.push({pointer:'/slaProperties/'+i,rule});
 return {fields,quality,sla};
}
