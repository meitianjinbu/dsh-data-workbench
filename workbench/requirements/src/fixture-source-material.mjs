import {createHash} from 'node:crypto'
const original='销售按CRM客户统计。\n财务金额包含关联冲销。'
const bytes=Buffer.from(original,'utf8')
export const fixtureSourceRef=Object.freeze({id:'fixture-renewal-chat',version:'1',locator:'fixture:renewal-chat:1',kind:'CHAT',contentHash:createHash('sha256').update(bytes).digest('hex')})
export async function loadFixtureSourceMaterial({principal,demandId,ref,signal}){
 signal?.throwIfAborted()
 if(principal?.tenantId!=='local-fixture'||principal.actorId!=='local-bp'||!principal.roles.includes('DATA_BP')||!principal.projectIds?.includes('local-project')||demandId!=='local-demand'||Object.keys(fixtureSourceRef).some(key=>ref[key]!==fixtureSourceRef[key]))return {access:'DENY'}
 return {access:'ALLOW',tenantId:principal.tenantId,demandId,sourceId:ref.id,version:ref.version,locator:ref.locator,mediaType:'text/plain',bytes:Buffer.from(bytes)}
}
