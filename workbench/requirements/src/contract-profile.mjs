import {validateStandardInstance} from './standard-validation.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0
const array=x=>Array.isArray(x)?x:[]
const ops=['mustBe','mustNotBe','mustBeGreaterThan','mustBeGreaterOrEqualTo','mustBeLessThan','mustBeLessOrEqualTo','mustBeBetween','mustNotBeBetween']
const executable=q=>q&&ops.filter(k=>Object.hasOwn(q,k)&&q[k]!==null).length===1&&((q.type==='sql'&&text(q.query))||((q.type===undefined||q.type==='library')&&text(q.metric)))
const freshness=s=>s?.property==='freshness'&&typeof s.value==='number'&&Number.isFinite(s.value)&&s.value>0&&['s','sec','second','seconds','m','min','minute','minutes','h','hr','hour','hours','d','day','days'].includes(s.unit)
// Initial enterprise profile, not a new standard, semantic verifier or SQL executor.
// A candidate may be incomplete. Readiness is necessary, never sufficient for authorization.
export function assessDatasetProfile({product,contract,portId,lifecycle,stage}={}){
 if(!['CANDIDATE','HANDOFF','PUBLISH'].includes(stage)||!['CONTINUOUS','ONE_OFF','TIME_BOUND'].includes(lifecycle)||!text(portId))throw Error('INVALID_PROFILE_CONTEXT')
 const findings=[]
 const add=(code,path)=>findings.push({code,path})
 const validProduct=validateStandardInstance('ODPS',product).valid
 const validContract=validateStandardInstance('ODCS',contract).valid
 if(!validProduct)add('INVALID_ODPS','product')
 if(!validContract)add('INVALID_ODCS','contract')
 if(!validProduct||!validContract)return {profile:'DATASET_V1',stage,eligible:false,complete:false,findings,authorized:false}
 const port=array(product.outputPorts).find(p=>p.id===portId)
 const exact=port&&port.deprecated!==true&&product.deprecated!==true&&port.contractId===contract.id&&text(port.version)&&port.version===contract.version
 if(!exact)add('PORT_BINDING_UNRESOLVED','product.outputPorts')
 if(!text(product.domain))add('DOMAIN_MISSING','product.domain')
 if(!text(product.team?.name)&&!array(product.team?.members).some(m=>text(m.username)&&m.role==='owner'))add('OWNER_MISSING','product.team')
 if(!text(product.description?.purpose))add('PRODUCT_PURPOSE_MISSING','product.description.purpose')
 if(!text(contract.description?.purpose))add('CONTRACT_PURPOSE_MISSING','contract.description.purpose')
 const objects=array(contract.schema).filter(o=>o.deprecated!==true)
 if(!objects.length)add('SCHEMA_MISSING','contract.schema')
 for(const [i,o] of objects.entries()){
  const path='contract.schema['+i+']'
  if(!text(o.dataGranularityDescription))add('GRAIN_MISSING',path+'.dataGranularityDescription')
  const props=array(o.properties).filter(p=>p.deprecated!==true)
  if(!props.length||props.some(p=>!text(p.name)||!text(p.logicalType))||new Set(props.map(p=>p.name)).size!==props.length)add('TYPED_PROPERTIES_MISSING',path+'.properties')
  const quality=[...array(o.quality),...props.flatMap(p=>array(p.quality))]
  if(!quality.some(executable))add('EXECUTABLE_QUALITY_MISSING',path+'.quality')
 }
 if(lifecycle==='CONTINUOUS'&&!array(contract.slaProperties).some(freshness))add('MEASURABLE_FRESHNESS_MISSING','contract.slaProperties')
 if(stage==='PUBLISH'&&!array(contract.servers).some(s=>text(s.server)&&text(s.type)))add('SERVER_MISSING','contract.servers')
 return {profile:'DATASET_V1',stage,productHash:nativeDocumentHash(product),contractHash:nativeDocumentHash(contract),eligible:stage==='CANDIDATE'||findings.length===0,complete:findings.length===0,findings,authorized:false}
}
