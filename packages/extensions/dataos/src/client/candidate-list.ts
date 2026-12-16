import type { CandidateListResult,CandidateSummary,PortRequest } from '../types.ts'
import {record} from './contract-view.ts'
const hash=/^[a-f0-9]{64}$/
const id=/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
export function verifyCandidateList(value:unknown,port:PortRequest,baseHash:string):Extract<CandidateListResult,{status:'available'}>|undefined{
 if(!record(value)||value.status!=='available'||value.authorized!==false||value.demandId!==port.demandId||value.baseHash!==baseHash||!hash.test(baseHash)||typeof value.projectId!=='string'||!value.projectId.trim()||value.projectId.length>256||typeof value.hasMore!=='boolean'||!Array.isArray(value.candidates)||value.candidates.length>20)return undefined
 const candidates:CandidateSummary[]=[]
 const seen=new Set<string>()
 for(const item of value.candidates){
  if(!record(item)||typeof item.id!=='string'||!id.test(item.id)||seen.has(item.id)||typeof item.contentHash!=='string'||!hash.test(item.contentHash)||typeof item.candidateHash!=='string'||!hash.test(item.candidateHash))return undefined
  seen.add(item.id);candidates.push({id:item.id,contentHash:item.contentHash,candidateHash:item.candidateHash})
 }
 return {status:'available',projectId:value.projectId,demandId:port.demandId,baseHash,candidates,hasMore:value.hasMore,authorized:false}
}
