import React,{useState} from 'react';
import {ReactFlow,Background,Controls} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {projectPortGraph} from './port-graph.mjs';
import {createCandidate,acceptCandidate,undoCandidate} from './contract-candidate.mjs';
import {inspectContract} from './contract-inspection.mjs';
import {parsePortResourceAddress} from './port-resource-address.mjs';
export function PortResourceBody({useTabInfo,useResource}){
 const {tab}=useTabInfo();
 const address=tab.contentId;
 const snapshot=useResource(address);
 if(!parsePortResourceAddress(address)||snapshot.status!=='live'||snapshot.value?.status!=='available'){
  return <p role="status">{snapshot.status==='loading'?'正在读取授权资源…':'资源不可用'}</p>;
 }
 return <PortInspector key={address} view={snapshot.value.view} navigation={tab.navigation} scope={address}/>;
}
function PortInspector({view,navigation,scope}){
 const [section,setSection]=useState('structure');
 const [filter,setFilter]=useState('');
 const doc=view.contract;
 const {fields,quality,sla}=inspectContract(doc);
 const focus=navigation.params?.field;
 const tabs=[['graph','产品关系'],['review','本地候选审阅'],['structure','结构与语义'],['quality','质量规则'],['sla','服务等级'],['context','Context'],['native','原生文档']];
 const visible=fields.filter(x=>[x.name,x.object,x.field.description].some(s=>typeof s==='string'&&s.toLowerCase().includes(filter.toLowerCase())));
 return <section aria-label="授权端口契约">
 <header><h2>{view.productName} / {view.port.id}</h2><p>{doc.name??doc.id} · {doc.version}</p><p>已发布契约元数据 · 只读 · 不授予数据访问权限</p></header>
 <nav aria-label="契约视图">{tabs.map(([id,label])=><button key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>{label}</button>)}</nav>
 {section==='structure'&&<><label>查找字段<input value={filter} onChange={e=>setFilter(e.target.value)}/></label><table><thead><tr><th>对象 / 字段</th><th>类型</th><th>说明</th></tr></thead><tbody>{visible.map(x=><tr key={x.pointer} data-focused={focus===x.pointer}><td style={{paddingInlineStart:8+x.depth*16}}>{x.object} / {x.name}{focus===x.pointer?'（定位）':''}</td><td>{x.field.logicalType??'—'}</td><td>{x.field.description??'—'}</td></tr>)}</tbody></table>{!visible.length&&<p>没有匹配字段</p>}</>}
 {section==='graph'&&<PortGraph view={view} onContract={()=>setSection('structure')}/>}
 <div hidden={section!=='review'}><LocalReview key={view.contractRef.contentHash} base={doc} scope={scope}/></div>
 {section==='quality'&&<RuleList entries={quality}/>}
 {section==='sla'&&<RuleList entries={sla}/>}
 {section==='context'&&(doc.context===undefined?<p>未声明 Context</p>:<pre>{JSON.stringify(doc.context,null,2)}</pre>)}
 {section==='native'&&<pre>{JSON.stringify(doc,null,2)}</pre>}
 </section>;
}
function RuleList({entries}){
 return entries.length?<ul>{entries.map(x=><li key={x.pointer}><code>{x.pointer}</code><pre>{JSON.stringify(x.rule,null,2)}</pre></li>)}</ul>:<p>未声明相关规则</p>;
}

function PortGraph({view,onContract}){
 const graph=projectPortGraph(view);
 return <section aria-label="声明关系"><p>仅展示当前授权端口的声明绑定，不代表运行血缘。</p><div style={{height:320}}><ReactFlow nodes={graph.nodes} edges={graph.edges} nodesDraggable={false} nodesConnectable={false} onNodeClick={(_,node)=>{if(node.id==='contract')onContract()}} fitView><Background/><Controls/></ReactFlow></div><button onClick={onContract}>查看契约结构</button></section>;
}
function LocalReview({base,scope}){
 const [text,setText]=useState(()=>JSON.stringify(base,null,2));
 const [candidate,setCandidate]=useState(null);
 const [accepted,setAccepted]=useState(null);
 const [error,setError]=useState('');
 function review(){
  try{setCandidate(createCandidate(base,JSON.parse(text),scope));setError('');setAccepted(null)}catch(e){setCandidate(null);setError(e.message)}
 }
 return <section aria-label="本地候选审阅"><p>本地草稿，不保存、不发布、不授予权限。同一授权资源内切换视图保留草稿；关闭资源或撤权时清除。</p><label>候选 JSON<textarea rows={18} value={text} onChange={e=>{setText(e.target.value);setCandidate(null);setAccepted(null)}}/></label><button onClick={review}>比较候选</button>{error&&<p role="alert">{error}</p>}{candidate&&<><p>{candidate.changes.length} 项结构差异，尚未进行标准或语义验证。</p><ul>{candidate.changes.map(x=><li key={x.path}><code>{x.path}</code> · {x.kind}<pre>{JSON.stringify({before:x.before,after:x.after},null,2)}</pre></li>)}</ul><button onClick={()=>{try{setAccepted(acceptCandidate(candidate,base,scope));setCandidate(null)}catch(e){setError(e.message)}}}>接受为本地候选</button></>}{accepted&&<><p role="status">本地候选已接受，未提交至 Host。</p><button onClick={()=>{setText(JSON.stringify(undoCandidate(accepted),null,2));setAccepted(null)}}>撤销</button></>}</section>;
}
