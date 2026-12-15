export function projectPortGraph(view){
 if(view?.kind!=='AUTHORIZED_PORT_VIEW'||view.authorized!==false||view.dataAccessGranted!==false||!view.productRef||!view.port||!view.contractRef)return {nodes:[],edges:[]};
 const nodes=[
  {id:'product',position:{x:0,y:0},data:{label:view.productName??view.productRef.id,kind:'product'}},
  {id:'port',position:{x:240,y:0},data:{label:view.port.id,kind:'port'}},
  {id:'contract',position:{x:480,y:0},data:{label:view.contractRef.id+' · '+view.contractRef.version,kind:'contract'}}
 ];
 const edges=[['product','port'],['port','contract']].map(([source,target])=>({id:source+'-'+target,source,target,data:{evidence:'DECLARED'},label:'声明绑定'}));
 return {nodes,edges};
}
