import test from 'node:test'
import assert from 'node:assert/strict'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
test('resolution gateway rejects request supplied authorization and checks role',async()=>{
 const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
 const business={...bp,roles:['BUSINESS']}
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:c=>c})
 try{
 const request={demandId:'d',issueId:'i',decisionId:'r',commandId:'c',idempotencyKey:'c',expectedRevision:1,authorized:true,authorizeResolution:()=>{throw Error('must not execute')}}
 await assert.rejects(gateway.resolveReviewedIssue(bp,request),{code:'CAPABILITY_UNAVAILABLE'})
 await assert.rejects(gateway.resolveReviewedIssue(business,request),{code:'FORBIDDEN'})
 await assert.rejects(gateway.resolveReviewedIssue(bp,{...request,expectedRevision:0}),{code:'INVALID_INPUT'})
 }finally{gateway.close()}
})
