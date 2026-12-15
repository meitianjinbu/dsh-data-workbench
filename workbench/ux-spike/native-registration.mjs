import {assetTabDefinition,parseAssetAddress} from './asset-address.mjs';
// Same canonical JSON algorithm as the Host nativeDocumentHash; Web Crypto
// avoids bundling Node crypto or domain validators into the client.
function canonical(x){
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 if(x!==null&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
 if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return JSON.stringify(x);
 throw Error('INVALID_RESOURCE_DOCUMENT');
}
async function contentHash(document){
 const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(document)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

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
     const d=structuredClone(frame.document);
     const ports=structuredClone(frame.ports??[]);
     if(!d||d.id!==ref.id||d.version!==ref.version||frame.contentHash!==ref.contentHash||await contentHash(d)!==ref.contentHash||d.kind!==(ref.kind==='product'?'DataProduct':'DataContract')){
      yield {ok:true,value:{status:'unavailable'}};return;
     }
     if(signal.aborted)return;
     if(!Array.isArray(ports)){yield {ok:true,value:{status:'unavailable'}};return;}
     yield {ok:true,value:{status:'available',document:d,ports}};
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
