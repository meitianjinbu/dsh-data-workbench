import {parsePortResourceAddress} from './port-resource-address.mjs';
function canonical(value){
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 if(value===null||typeof value==='string'||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value)))return JSON.stringify(value);
 throw Error('INVALID_RESOURCE_VALUE');
}
async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
const unavailable=()=>({ok:true,value:{status:'unavailable'}});
export function createPortResourceProvider(readAuthorized){
 if(typeof readAuthorized!=='function')throw Error('MISSING_AUTHORIZED_READER');
 return {protocol:'dataos-port',async *open(address,{signal}){
  if(signal.aborted)return;
  const query=parsePortResourceAddress(address);
  if(!query){yield unavailable();return;}
  try{
   for await(const frame of readAuthorized(query,{signal})){
    if(signal.aborted)return;
    if(frame?.status!=='available'){yield unavailable();return;}
    const v=structuredClone(frame.view),ref=v?.contractRef;
    if(v?.kind!=='AUTHORIZED_PORT_VIEW'||v.authorized!==false||v.dataAccessGranted!==false||
      canonical(v.productRef)!==canonical(query.productRef)||v.releaseHash!==query.releaseHash||v.port?.id!==query.portId||
      ref?.kind!=='DataContract'||v.contract?.kind!==ref.kind||v.contract.id!==ref.id||v.contract.version!==ref.version||
      await digest(v.contract)!==ref.contentHash){yield unavailable();return;}
    if(signal.aborted)return;
    yield {ok:true,value:{status:'available',view:{kind:v.kind,productRef:v.productRef,releaseHash:v.releaseHash,port:{id:v.port.id,description:v.port.description},productName:v.productName,contractRef:ref,contract:v.contract,authorized:false,dataAccessGranted:false}}};
   }
  }catch(error){
   if(signal.aborted)return;
  }
  if(!signal.aborted)yield unavailable();
 }};
}
