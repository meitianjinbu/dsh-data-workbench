import {assetTabDefinition,parseAssetAddress} from './asset-address.mjs';

// Experimental composition seam. Host reader must enforce current authorization
// on every frame and emit revocation; registration itself grants no access.
export function registerProfessionalWorkspace(ctx,{readAuthorized,ProductBody,ContractBody}){
 if(typeof readAuthorized!=='function'||typeof ProductBody!=='function'||typeof ContractBody!=='function')throw Error('MISSING_WORKSPACE_DEPENDENCY');
 ctx.effect(()=>ctx.resources.register({
  protocol:'dataos',
  async *open(address,{signal}){
   const ref=parseAssetAddress(address);
   // No content on invalid or unauthorized references, including cached content.
   if(!ref){yield {ok:true,value:{status:'unavailable'}};return;}
   try{
    for await(const frame of readAuthorized(ref,{signal})){
     if(signal.aborted)return;
     if(frame?.status!=='authorized'){yield {ok:true,value:{status:'unavailable'}};return;}
     const d=frame.document;
     if(!d||d.id!==ref.id||d.version!==ref.version||frame.contentHash!==ref.contentHash||d.kind!==(ref.kind==='product'?'DataProduct':'DataContract')){
      yield {ok:true,value:{status:'unavailable'}};return;
     }
     yield {ok:true,value:{status:'available',document:d,ports:frame.ports??[]}};
    }
    if(!signal.aborted)yield {ok:true,value:{status:'unavailable'}};
   }catch{
    if(!signal.aborted)yield {ok:true,value:{status:'unavailable'}};
   }
  }
 }), 'dataos-spike: resource provider');
 for(const [kind,Body] of [['product',ProductBody],['contract',ContractBody]]){
  const definition=assetTabDefinition(kind);
  ctx.effect(()=>ctx.sidebarRightTabs.register(definition),'dataos-spike: '+kind+' type');
  ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:definition.id},Body)),'dataos-spike: '+kind+' body');
 }
}
