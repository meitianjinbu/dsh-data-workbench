import React,{useState} from 'react';
import {ReactFlow,Background,Controls} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {parseAssetAddress} from './asset-address.mjs';

// DSH supplies both hooks. Do not retain previously authorized content
// in component state. Only a live, available resource may render a document.
export function ResourceBody({useTabInfo,useResource}){
 const {tab}=useTabInfo();
 const address=tab.navigation.address;
 const snapshot=useResource(address);
 if(snapshot.status!=='live'||snapshot.value?.status!=='available'){
  return <p role="status">{snapshot.status==='loading'?'正在读取资源…':'资源不可用'}</p>;
 }
 const ref=parseAssetAddress(address);
 if(!ref)return <p role="status">资源不可用</p>;
 return ref.kind==='product'
  ? <ProductView key={address} value={snapshot.value} openResource={a=>tab.actions.openResource(a)}/>
  : <ContractView key={address} document={snapshot.value.document} navigation={tab.navigation}/>;
}
function ProductView({value,openResource}){
 const [selection,setSelection]=useState('');
 const ports=value.ports;
 const selected=ports.find(p=>p.id===selection);
 const nodes=[{id:'product',type:'input',position:{x:0,y:100},data:{label:value.document.name??value.document.id}},...ports.map((p,i)=>({id:'port:'+p.id,type:'output',position:{x:260,y:i*90},data:{label:p.name}}))];
 const edges=ports.map(p=>({id:'edge:'+p.id,source:'product',target:'port:'+p.id}));
 return <section aria-label="产品关系"><h2>{value.document.name??value.document.id}</h2>
 <small>声明绑定 · 非运行血缘</small>
 <div style={{height:360}}><ReactFlow nodes={nodes} edges={edges} nodesDraggable={false} nodesConnectable={false} onNodeClick={(_,n)=>setSelection(n.id.startsWith('port:')?n.id.slice(5):'')} fitView><Background/><Controls/></ReactFlow></div>
 {selected&&<section><h3>{selected.name}</h3>{selected.address?<button onClick={()=>openResource(selected.address)}>打开契约</button>:<p role="status">{selected.reason==='DEPRECATED'?'端口已废弃':'尚未绑定契约'}</p>}</section>}</section>;
}
function ContractView({document,navigation}){
 const [view,setView]=useState('schema');
 const field=typeof navigation.params?.field==='string'?navigation.params.field:null;
 return <section aria-label="契约"><h2>{document.name??document.id} · {document.version}</h2>
 <small>只读资产版本</small>
 <div><button aria-pressed={view==='schema'} onClick={()=>setView('schema')}>结构与语义</button><button aria-pressed={view==='json'} onClick={()=>setView('json')}>原生文档</button></div>
 {view==='json'?<pre>{JSON.stringify(document,null,2)}</pre>:document.schema?.map((object,oi)=><section key={oi}><h3>{object.name}</h3><table><thead><tr><th>字段</th><th>类型</th><th>说明</th></tr></thead><tbody>{object.properties?.map((p,pi)=><tr key={pi} data-focused={field===`/schema/${oi}/properties/${pi}`}><td>{p.name}</td><td>{p.logicalType}</td><td>{p.description??'—'}</td></tr>)}</tbody></table></section>)}</section>;
}
