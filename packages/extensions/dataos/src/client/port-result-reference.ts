import { canonical, record } from './contract-view.ts'
import { parsePortAddress } from './address.ts'

export interface PortResultReference {
  address:string; productId:string; productVersion:string; portId:string; contractId:string; contractVersion:string; baseHash:string
}
const hash=/^[a-f0-9]{64}$/
/** Presentation reference from a settled native tool receipt, never model prose.
 * Exact call/result agreement required. Host independently reauthorizes on open. */
export function portResultReference(argsRaw:string,resultRaw:string):PortResultReference|undefined {
  if(argsRaw.length>16000||resultRaw.length>65536)return undefined
  try{
    const args:unknown=JSON.parse(argsRaw),envelope:unknown=JSON.parse(resultRaw)
    if(!record(args)||typeof args.demandId!=='string'||typeof args.requestJson!=='string'||!record(envelope)||
       envelope.demandId!==args.demandId||envelope.authorized!==false||envelope.dataAccessGranted!==false||!record(envelope.result))return undefined
    const requested:unknown=JSON.parse(args.requestJson)
    const result=envelope.result
    if(!record(requested)||!record(result.productRef)||!record(requested.productRef)||!record(result.contractRef)||!record(result.contract)||
       result.authorized!==false||result.dataAccessGranted!==false||result.portId!==requested.portId||result.releaseHash!==requested.releaseHash)return undefined
    const ref=result.productRef,contract=result.contractRef,doc=result.contract
    if(ref.kind!=='DataProduct'||contract.kind!=='DataContract'||doc.kind!=='DataContract'||
       doc.id!==contract.id||doc.version!==contract.version||typeof contract.id!=='string'||typeof contract.version!=='string'||
       typeof contract.contentHash!=='string'||!hash.test(contract.contentHash))return undefined
    if(canonical(ref)!==canonical(requested.productRef))return undefined
    const parts=[args.demandId,ref.domainId,ref.id,ref.version,ref.contentHash,result.portId,result.releaseHash]
    if(!parts.every(v=>typeof v==='string'))return undefined
    const address='dsh-resource://dataos-port/'+parts.join('/')
    const parsed=parsePortAddress(address)
    if(!parsed)return undefined
    return {address,productId:parsed.productRef.id,productVersion:parsed.productRef.version,portId:parsed.portId,contractId:contract.id,contractVersion:contract.version,baseHash:contract.contentHash}
  }catch{return undefined}
}
