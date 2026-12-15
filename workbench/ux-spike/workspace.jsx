import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ReactFlow,Background,Controls,applyNodeChanges} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import fixture from './workspace-fixture.json';
import './workspace.css';
const {product,ports,contracts}=fixture;
const initialNodes=[{id:'product',position:{x:30,y:130},data:{label:product.name??product.id},type:'input'},...ports.map((p,i)=>({id:p.id,position:{x:330,y:40+i*95},data:{label:p.name},type:'output'}))];
const edges=ports.map(p=>({id:'edge-'+p.id,source:'product',target:p.id,style:{stroke:p.address?'#64748b':'#cbd5e1',strokeDasharray:p.address?undefined:'4 4'}}));
function App(){
 const [nodes,setNodes]=useState(initialNodes);
 const [selected,setSelected]=useState(null);
 const [tabs,setTabs]=useState([]);
 const [active,setActive]=useState('product');
 const [view,setView]=useState('schema');
 const [focus,setFocus]=useState('');
 const [drafts,setDrafts]=useState({});
 const [review,setReview]=useState({});
 const [pending,setPending]=useState(false);
 const edit=drafts[active];
 const result=review[active];
 const change=(objectIndex,fieldIndex,description)=>{
   setDrafts(d=>({...d,[active]:{objectIndex,fieldIndex,description}}));
   setReview(r=>({...r,[active]:null}));
 };
 const validate=async()=>{
   if(!edit||pending)return;
   const address=active;
   setPending(true);
   try{
     const res=await fetch('/spike/review-description',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address,...edit})});
     if(!res.ok)throw Error('REJECTED');
     const value=await res.json();
     setReview(r=>({...r,[address]:value}));
   }catch{setReview(r=>({...r,[address]:{error:true}}));}
   finally{setPending(false);}
 };
 const port=ports.find(p=>p.id===selected);
 const contract=contracts[active];
 const open=p=>{if(!p?.address||!contracts[p.address])return;setTabs(t=>t.includes(p.address)?t:[...t,p.address]);setActive(p.address);setView('schema');};
 const close=a=>{if(drafts[a]||pending)return;setTabs(t=>t.filter(x=>x!==a));if(active===a)setActive('product');};
 return <div className="shell">
 <aside><strong>DataOS</strong><small>组件融合实验</small><button>我的工作</button><button className="current">项目 · 续约风险</button><button>数据产品</button><p>测试数据 · 非真实 DSH</p></aside>
 <main><header><div><small>项目 / 客户经营</small><h1>客户续约风险</h1></div><span className="tag">绑定关系已校验</span></header>
 <nav aria-label="工作阶段"><b>01 需求与承诺</b><span>02 实施</span><span>03 验收</span><span>04 运行</span></nav>
 <section className="tabs" aria-label="专业对象"><button aria-pressed={active==='product'} onClick={()=>setActive('product')}>产品关系</button>{tabs.map(a=><div key={a} className="tab"><button aria-pressed={active===a} onClick={()=>setActive(a)}>{contracts[a].name??contracts[a].id} · {contracts[a].version}</button><button aria-label={'关闭 '+contracts[a].id} onClick={()=>close(a)}>×</button></div>)}</section>
 <div className="work" hidden={active!=='product'}><div className="graph"><div className="sectionhead"><h2>产品与输出端口</h2><small>声明绑定 · 非运行血缘</small></div><ReactFlow nodes={nodes} edges={edges} onNodesChange={changes=>setNodes(n=>applyNodeChanges(changes,n))} onNodeClick={(_,n)=>setSelected(n.id)} nodesConnectable={false} fitView><Background/><Controls/></ReactFlow></div><section className="details"><h2>端口详情</h2>{port?<><h3>{port.name}</h3>{port.address?<><p>ODCS · {port.contractId} · {port.contractVersion}</p><button className="primary" onClick={()=>open(port)}>打开契约</button></>:<p role="status">{port.reason==='DEPRECATED'?'端口已废弃':'尚未绑定契约'}</p>}</>:<p>选择一个输出端口</p>}</section></div>
 {contract&&<article className="editor"><div className="sectionhead"><h2>{contract.name??contract.id} · {contract.version}</h2><span>只读已绑定版本</span></div><div className="views"><button aria-pressed={view==='schema'} onClick={()=>setView('schema')}>结构与语义</button><button aria-pressed={view==='json'} onClick={()=>setView('json')}>原生文档</button><button onClick={()=>setActive('product')}>返回产品</button></div>{view==='schema'?contract.schema?.map((obj,oi)=><section key={obj.name}><h3>{obj.name}</h3><table><thead><tr><th>字段</th><th>逻辑类型</th><th>说明</th></tr></thead><tbody>{obj.properties?.map((p,pi)=><tr key={p.name} data-focused={focus===p.name}><td>{p.name}</td><td>{p.logicalType}</td><td>{p.description??'—'} <button disabled={pending||!!edit} onClick={()=>change(oi,pi,p.description??'')}>编辑说明</button></td></tr>)}</tbody></table></section>):<pre>{JSON.stringify(contract,null,2)}</pre>}{edit&&<section className="draft"><h3>字段说明草稿</h3><p>原值：{contract.schema[edit.objectIndex].properties[edit.fieldIndex].description??'未填写'}</p><label>候选说明<textarea disabled={pending} value={edit.description} onChange={e=>change(edit.objectIndex,edit.fieldIndex,e.target.value)}/></label><button disabled={pending} onClick={validate}>验证候选</button><button disabled={pending} onClick={()=>{setDrafts(d=>({...d,[active]:null}));setReview(r=>({...r,[active]:null}));}}>丢弃草稿</button>{result&&<p role="status">{result.error?'验证失败':result.validation?.valid?'标准结构通过 · 未授权发布':'标准结构不合法'}</p>}</section>}</article>}
 </main><aside className="ai"><h2>工作协作</h2><p>已解析输出端口的契约引用。选择端口查看消费约定。</p><small>固定提示，非真实 Agent</small>{contract&&<button onClick={()=>{setView('schema');setFocus(contract.schema?.[0]?.properties?.[0]?.name??'')}}>定位首个字段</button>}</aside></div>;
}
createRoot(document.getElementById('root')).render(<App/>);
