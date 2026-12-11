// Independent fixture oracle, deliberately does not call the profiling implementation.
// Only validates explicit source/version/locator combinations, never model assertions.
const oracle=Object.freeze({
 'contract-history':Object.freeze({locator:'fixture:asset/contracts',outcome:'FAIL',method:'fixture-contract-grain-check'}),
 'finance-adjustments':Object.freeze({locator:'fixture:asset/finance-adjustments',outcome:'FAIL',method:'fixture-signed-adjustment-classification-check'}),
 'contract-lineage':Object.freeze({locator:'fixture:lineage/contracts',outcome:'FAIL',method:'fixture-identity-uniqueness-check'})
})
export async function verifyFixtureSource({candidate,principal,demandId,signal}){
 signal?.throwIfAborted()
 if(principal?.tenantId!=='local-fixture'||principal.actorId!=='local-bp'||!principal.roles?.includes('DATA_BP')||!principal.projectIds?.includes('local-project'))throw Error('FORBIDDEN')
 if(typeof demandId!=='string'||!demandId.trim())throw Error('INVALID_DEMAND')
 const expected=Object.hasOwn(oracle,candidate?.sourceId)?oracle[candidate.sourceId]:undefined
 if(!expected||candidate.revision!==1||candidate.locator!==expected.locator)throw Error('UNVERIFIED_SOURCE')
 return {access:'ALLOW',sourceId:candidate.sourceId,revision:1,independent:true,method:expected.method,locator:expected.locator,outcome:expected.outcome}
}
