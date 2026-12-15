import React,{useState} from 'react';
import {inspectContract} from './contract-inspection.mjs';
import {parsePortResourceAddress} from './port-resource-address.mjs';
export function PortResourceBody({useTabInfo,useResource}){
 const {tab}=useTabInfo();
 const address=tab.contentId;
 const snapshot=useResource(address);
 if(!parsePortResourceAddress(address)||snapshot.status!=='live'||snapshot.value?.status!=='available'){
  return <p role="status">{snapshot.status==='loading'?'正在读取授权资源…':'资源不可用'}</p>;
 }
 return <PortInspector key={address} view={snapshot.value.view} navigation={tab.navigation}/>;
}
function PortInspector({view,navigation}){
 const [section,setSection]=useState('structure');
 const [filter,setFilter]=useState('');
 const doc=view.contract;
 const {fields,quality,sla}=inspectContract(doc);
 const focus=navigation.params?.field;
 const tabs=[['structure','结构与语义'],['quality','质量规则'],['sla','服务等级'],['context','Context'],['native','原生文档']];
 const visible=fields.filter(x=>[x.name,x.object,x.field.description].some(s=>typeof s==='string'&&s.toLowerCase().includes(filter.toLowerCase())));
 return <section aria-label="授权端口契约">
 <header><h2>{view.productName} / {view.port.id}</h2><p>{doc.name??doc.id} · {doc.version}</p><p>已发布契约元数据 · 只读 · 不授予数据访问权限</p></header>
 <nav aria-label="契约视图">{tabs.map(([id,label])=><button key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>{label}</button>)}</nav>
 {section==='structure'&&<><label>查找字段<input value={filter} onChange={e=>setFilter(e.target.value)}/></label><table><thead><tr><th>对象 / 字段</th><th>类型</th><th>说明</th></tr></thead><tbody>{visible.map(x=><tr key={x.pointer} data-focused={focus===x.pointer}><td style={{paddingInlineStart:8+x.depth*16}}>{x.object} / {x.name}{focus===x.pointer?'（定位）':''}</td><td>{x.field.logicalType??'—'}</td><td>{x.field.description??'—'}</td></tr>)}</tbody></table>{!visible.length&&<p>没有匹配字段</p>}</>}
 {section==='quality'&&<RuleList entries={quality}/>}
 {section==='sla'&&<RuleList entries={sla}/>}
 {section==='context'&&(doc.context===undefined?<p>未声明 Context</p>:<pre>{JSON.stringify(doc.context,null,2)}</pre>)}
 {section==='native'&&<pre>{JSON.stringify(doc,null,2)}</pre>}
 </section>;
}
function RuleList({entries}){
 return entries.length?<ul>{entries.map(x=><li key={x.pointer}><code>{x.pointer}</code><pre>{JSON.stringify(x.rule,null,2)}</pre></li>)}</ul>:<p>未声明相关规则</p>;
}
