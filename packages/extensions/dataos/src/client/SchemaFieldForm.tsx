import { Button, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { logicalTypes, semanticTypes, type FieldValues, type FieldOperation } from './field-editor.ts'

export function SchemaFieldForm({operation,onChange,onApply,onCancel}:{
  operation:FieldOperation;onChange:(next:FieldOperation)=>void;onApply:()=>void;onCancel:()=>void
}){
  if(operation.kind==='remove')return <section aria-label="删除字段确认" style={{display:'grid',gap:8,padding:12,border:'1px solid currentColor',borderRadius:8}}>
    <Tag tone="warning">候选结构变更</Tag><strong>删除此字段及其子字段？</strong><small>仅修改当前草稿，不会自动改写依赖或已发布契约。请审阅差异并执行 Host 校验。</small>
    <div style={{display:'flex',gap:8}}><Button variant="outline" onClick={onApply}>确认删除字段</Button><Button onClick={onCancel}>取消</Button></div>
  </section>
  const v=operation.values
  function update<K extends keyof FieldValues>(key:K,value:FieldValues[K]){
    if(operation.kind==='remove')return
    onChange({...operation,values:{...operation.values,[key]:value}})
  }
  return <section aria-label="字段属性编辑" style={{display:'grid',gap:10,border:'1px solid var(--dsw-alias-border-default,currentColor)',borderRadius:10,padding:12}}>
    <div style={{display:'flex',alignItems:'center',gap:8}}><strong>{operation.kind==='add'?'新增字段':'编辑字段属性'}</strong><Tag tone="warning">候选草稿</Tag></div>
    <small style={{overflowWrap:'anywhere'}}>{operation.pointer}</small>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:10}}>
      <label>字段名称<Input value={v.name} onChange={e=>update('name',e.currentTarget.value)}/></label>
      <label>业务名称<Input value={v.businessName} onChange={e=>update('businessName',e.currentTarget.value)}/></label>
      <label>逻辑类型<select value={v.logicalType} onChange={e=>update('logicalType',e.currentTarget.value)}><option value="">未声明</option>{v.logicalType&&!logicalTypes.some(t=>t===v.logicalType)&&<option>{v.logicalType}</option>}{logicalTypes.map(type=><option key={type}>{type}</option>)}</select></label>
      <label>物理类型<Input value={v.physicalType} onChange={e=>update('physicalType',e.currentTarget.value)}/></label>
      <label>语义角色<select value={v.semanticType} onChange={e=>update('semanticType',e.currentTarget.value)}><option value="">未声明</option>{v.semanticType&&!semanticTypes.some(t=>t===v.semanticType)&&<option>{v.semanticType}</option>}{semanticTypes.map(type=><option key={type}>{type}</option>)}</select></label>
      {(['required','unique'] as const).map(key=><label key={key}>{key==='required'?'必填约束':'唯一约束'}<select value={v[key]} onChange={e=>{const next=e.currentTarget.value;if(next===''||next==='true'||next==='false')update(key,next)}}><option value="">未声明</option><option value="true">是</option><option value="false">否</option></select></label>)}
    </div>
    <label>业务描述<textarea rows={4} style={{width:'100%',boxSizing:'border-box'}} value={v.description} onChange={e=>update('description',e.currentTarget.value)}/></label>
    <small>名称或类型变化可能影响依赖；不会自动改写引用。实际标准、语义和权限仍须验证。</small>
    <div style={{display:'flex',gap:8}}><Button variant="primary" disabled={!v.name.trim()} onClick={onApply}>应用到草稿</Button><Button onClick={onCancel}>取消</Button></div>
  </section>
}
