import {describe,expect,it} from 'vitest'
import {portResultReference} from '../src/client/port-result-reference.ts'
const productRef={kind:'DataProduct',domainId:'sales',id:'orders',version:'1.2.0',contentHash:'a'.repeat(64)}
const request={productRef,releaseHash:'b'.repeat(64),portId:'out'}
const args=JSON.stringify({demandId:'d1',requestJson:JSON.stringify(request)})
const contractRef={kind:'DataContract',domainId:'sales',id:'c',version:'1.0',contentHash:'c'.repeat(64)}
const result={...request,contractRef,contract:{kind:'DataContract',id:'c',version:'1.0'},authorized:false,dataAccessGranted:false}
const envelope={demandId:'d1',result,authorized:false,dataAccessGranted:false}
describe('native resolved-port tool receipt',()=>{
 it('builds an exact resource address from a matching result',()=>{
  expect(portResultReference(args,JSON.stringify(envelope))).toEqual({address:'dsh-resource://dataos-port/d1/sales/orders/1.2.0/'+'a'.repeat(64)+'/out/'+'b'.repeat(64),productId:'orders',productVersion:'1.2.0',portId:'out',contractId:'c',contractVersion:'1.0',baseHash:'c'.repeat(64)})
 })
 it('rejects mismatched demand, port, release, product and contract identities',()=>{
  expect(portResultReference(args,JSON.stringify({...envelope,demandId:'d2'}))).toBeUndefined()
  for(const patch of [{portId:'private'},{releaseHash:'d'.repeat(64)},{productRef:{...productRef,domainId:'finance'}},{contract:{...result.contract,id:'other'}},{contractRef:{...contractRef,contentHash:'invalid'}}]){
   expect(portResultReference(args,JSON.stringify({...envelope,result:{...result,...patch}}))).toBeUndefined()
  }
 })
 it('rejects claims of permission, malformed output and address traversal',()=>{
  expect(portResultReference(args,JSON.stringify({...envelope,authorized:true}))).toBeUndefined()
  expect(portResultReference(args,JSON.stringify({...envelope,result:{...result,dataAccessGranted:true}}))).toBeUndefined()
  expect(portResultReference(args,'model prose')).toBeUndefined()
  expect(portResultReference(JSON.stringify({demandId:'../d1',requestJson:JSON.stringify(request)}),JSON.stringify({...envelope,demandId:'../d1'}))).toBeUndefined()
 })
})
