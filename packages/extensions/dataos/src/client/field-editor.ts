import { candidateDiff, inspectContract, record } from './contract-view.ts'

/** A projection of the same draft used for Host validation, never a parallel document. */
export function projectDraft(base: Record<string,unknown>, raw: string): Record<string,unknown> | undefined {
  try {
    const value: unknown=JSON.parse(raw)
    if (!record(value)) return undefined
    candidateDiff(base,value)
    return value
  } catch { return undefined }
}

/** Only a verified field pointer can be edited. Reject any intervening draft change. */
export function editFieldDescription(base: Record<string,unknown>, current: string, observed: string, pointer: string, description: string): string {
  if (current !== observed) throw Error('STALE_FIELD_EDIT')
  const value: unknown=JSON.parse(current)
  if (!record(value)) throw Error('INVALID_CANDIDATE')
  candidateDiff(base,value)
  const field=inspectContract(value).fields.find(item=>item.pointer===pointer)
  if (!field) throw Error('UNKNOWN_FIELD')
  if (field.field.description === description || (field.field.description === undefined && description === '')) return current
  field.field.description=description
  return JSON.stringify(value,null,2)
}

export const logicalTypes = ['string','date','timestamp','time','number','integer','object','array','boolean','map','vector'] as const
export const semanticTypes = ['column','measure','dimension'] as const
export interface FieldValues {
  name:string; description:string; businessName:string; logicalType:string; physicalType:string; semanticType:string;
  required:''|'true'|'false'; unique:''|'true'|'false'
}
export function fieldValues(field:Record<string,unknown>):FieldValues {
  const str=(key:string)=>typeof field[key]==='string'?String(field[key]):''
  const flag=(key:string):FieldValues['required']=>field[key]===true?'true':field[key]===false?'false':''
  return {name:str('name'),description:str('description'),businessName:str('businessName'),logicalType:str('logicalType'),physicalType:str('physicalType'),semanticType:str('semanticType'),required:flag('required'),unique:flag('unique')}
}
export type FieldOperation =
  | {kind:'edit';pointer:string;values:FieldValues}
  | {kind:'add';pointer:string;values:FieldValues}
  | {kind:'remove';pointer:string}
export interface FieldParent {pointer:string; label:string}
export function fieldParents(document:Record<string,unknown>):FieldParent[] {
  const parents:FieldParent[]=[]
  if(Array.isArray(document.schema)) document.schema.forEach((obj,i)=>{if(record(obj)) parents.push({pointer:'/schema/'+i,label:String(obj.name??'')})})
  for(const f of inspectContract(document).fields) if(f.field.logicalType==='object') parents.push({pointer:f.pointer,label:f.object+' / '+f.name})
  return parents
}
function arrayAt(document:Record<string,unknown>,pointer:string):unknown[] {
  let value:unknown=document
  for(const part of pointer.split('/').slice(1)) {
    if(Array.isArray(value) && /^(0|[1-9][0-9]*)$/.test(part)) value=value[Number(part)]
    else if(record(value) && (part==='schema'||part==='properties')) value=value[part]
    else throw Error('UNKNOWN_FIELD_PARENT')
  }
  if(!Array.isArray(value))throw Error('UNKNOWN_FIELD_PARENT')
  return value
}
function parentObject(document:Record<string,unknown>,pointer:string):Record<string,unknown> {
  if(!fieldParents(document).some(parent=>parent.pointer===pointer))throw Error('UNKNOWN_FIELD_PARENT')
  let value:unknown=document
  for(const part of pointer.split('/').slice(1)){
    if(Array.isArray(value)&&/^(0|[1-9][0-9]*)$/.test(part))value=value[Number(part)]
    else if(record(value)&&(part==='schema'||part==='properties'))value=value[part]
    else throw Error('UNKNOWN_FIELD_PARENT')
  }
  if(!record(value))throw Error('UNKNOWN_FIELD_PARENT')
  return value
}
function assignValues(target:Record<string,unknown>,values:FieldValues,siblings:unknown[]) {
  if(!values.name.trim())throw Error('FIELD_NAME_REQUIRED')
  if(siblings.some(item=>record(item)&&item!==target&&item.name===values.name))throw Error('DUPLICATE_FIELD_NAME')
  if(values.logicalType && !logicalTypes.some(type=>type===values.logicalType))throw Error('INVALID_LOGICAL_TYPE')
  if(values.semanticType && !semanticTypes.some(type=>type===values.semanticType))throw Error('INVALID_SEMANTIC_TYPE')
  if(Array.isArray(target.properties)&&target.properties.length>0&&values.logicalType!=='object'&&values.logicalType!==target.logicalType)throw Error('NESTED_FIELDS_PRESENT')
  const before=fieldValues(target)
  for(const key of ['name','description','businessName','logicalType','physicalType','semanticType'] as const){
    if(values[key]===before[key])continue
    if(values[key]==='')delete target[key]
    else target[key]=values[key]
  }
  for(const key of ['required','unique'] as const){
    if(values[key]===before[key])continue
    if(values[key]==='')delete target[key]
    else target[key]=values[key]==='true'
  }
}
/** Local draft mutation only. Host validates the resulting entire native document.
 * No inferred relationship rewrite, publishing, or permission decision. */
export function applyFieldOperation(base:Record<string,unknown>,current:string,observed:string,operation:FieldOperation):string {
  if(current!==observed)throw Error('STALE_FIELD_EDIT')
  const document=projectDraft(base,current)
  if(!document)throw Error('INVALID_CANDIDATE')
  if(operation.kind==='add'){
    const parent=parentObject(document,operation.pointer)
    if(parent.properties===undefined)parent.properties=[]
    if(!Array.isArray(parent.properties))throw Error('UNKNOWN_FIELD_PARENT')
    const target:Record<string,unknown>={}
    assignValues(target,operation.values,parent.properties)
    parent.properties.push(target)
  }else{
    const field=inspectContract(document).fields.find(f=>f.pointer===operation.pointer)
    if(!field)throw Error('UNKNOWN_FIELD')
    const siblings=arrayAt(document,operation.pointer.slice(0,operation.pointer.lastIndexOf('/')))
    if(operation.kind==='remove')siblings.splice(siblings.indexOf(field.field),1)
    else assignValues(field.field,operation.values,siblings)
  }
  const changes=candidateDiff(JSON.parse(current),document)
  return changes.length?JSON.stringify(document,null,2):current
}
