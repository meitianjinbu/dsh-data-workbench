import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ReactFlow,Background,Controls,Position} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './experience-tokens.css';
import './recovery-graph.css';
const h=React.createElement;
function Graph({snapshot,openContract}){
 const [selection,setSelection]=useState(null);
 const {product,contract}=snapshot;
 const ports=product.outputPorts??[];
 const bound=p=>!p.deprecated&&p.contractId===contract.id&&p.version===contract.version;
 const label=(kind,name,meta)=>h('div',{className:'rg-label'},h('small',null,kind),h('strong',null,name),h('small',null,meta));
 const node=(id,x,y,data)=>({id,position:{x,y},data:{label:data},sourcePosition:Position.Right,targetPosition:Position.Left,style:{width:176}});
 const nodes=[node('product',0,Math.max(0,(ports.length-1)*48),label('ODPS 产品',product.name??product.id,product.version)),...ports.map((p,i)=>node('port:'+i,228,i*96,label('输出端口',p.name??p.id,bound(p)?'精确版本引用':p.deprecated?'已废弃':'未解析'))),node('contract',456,Math.max(0,(ports.length-1)*48),label('ODCS 契约',contract.name??contract.id,contract.version))];
 const edges=ports.flatMap((p,i)=>[{id:'output:'+i,source:'product',target:'port:'+i},...(bound(p)?[{id:'binding:'+i,source:'port:'+i,target:'contract',label:'引用',style:{stroke:'var(--dataos-brand)'}}]:[])]);
 const selectedPort=selection?.startsWith('port:')?ports[Number(selection.slice(5))]:null;
 const canOpen=selection==='contract'?ports.some(bound):selectedPort&&bound(selectedPort);
 return h('section',{'aria-label':'产品与契约关系',className:'rg-section'},
 h('header',{className:'rg-heading'},h('strong',null,'产品与契约关系'),h('small',null,'声明引用 · 模拟项目，非运行血缘')),
 h('div',{className:'rg-canvas'},h(ReactFlow,{nodes,edges,fitView:true,fitViewOptions:{padding:.12},minZoom:.3,maxZoom:1.6,nodesDraggable:false,nodesConnectable:false,deleteKeyCode:null,onNodeClick:(_,n)=>setSelection(n.id),onNodeDoubleClick:(_,n)=>setSelection(n.id)},h(Background,{gap:20,size:1}),h(Controls,{showInteractive:false}))),
 h('details',{className:'rg-list'},h('summary',null,'关系清单 · 键盘与窄屏替代视图'),
  h('div',{className:'rg-list-items'},h('button',{'aria-pressed':selection==='product',onClick:()=>setSelection('product')},product.name??product.id),
   ...ports.map((p,i)=>h('button',{key:p.id??i,'aria-pressed':selection==='port:'+i,onClick:()=>setSelection('port:'+i)},(p.name??p.id)+' · '+(bound(p)?'精确引用':'未解析'))),
   h('button',{'aria-pressed':selection==='contract',onClick:()=>setSelection('contract')},contract.id+' · '+contract.version))),
 h('div',{className:'rg-detail'},h('span',null,selectedPort?selectedPort.name+' · '+(bound(selectedPort)?'契约引用已匹配':'无可用契约引用'):selection==='contract'?contract.id+' · '+contract.version:selection==='product'?product.id+' · '+product.version:'选择节点查看引用关系'),
 canOpen?h('button',{className:'primary',onClick:()=>queueMicrotask(()=>openContract(snapshot,selection==='contract'?null:Number(selection.slice(5))))},'查看契约结构'):null));
}
let root=null;
function unmount(){if(root){root.unmount();root=null;}}
function mount(){
 const bridge=window.dataosRecoveryGraph;
 const host=document.querySelector('.cs-layout main .cs-graph');
 if(!bridge||!host)return;
 const snapshot=bridge.read();
 if(!snapshot)return;
 unmount();
 host.className='dataos-recovery-graph';
 host.replaceChildren();
 root=createRoot(host);
 root.render(h(Graph,{snapshot,openContract:bridge.openContract}));
}
window.addEventListener('dataos:before-render',unmount);
window.addEventListener('dataos:render',mount);
mount();
