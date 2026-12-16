import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { portResultReference,type PortResultReference } from './port-result-reference.ts'

export function ProductPortCard({reference,open}:{reference:PortResultReference;open:(reference:PortResultReference,view:'contract'|'relations'|'quality')=>void}){
  return <section aria-label="数据产品调查结果" style={{display:'grid',gap:8,border:'1px solid var(--dsw-alias-border-default,currentColor)',borderRadius:8,padding:10}}>
    <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}><Tag tone="info">数据产品调查</Tag><small>已返回契约引用</small></div>
    <div style={{display:'grid',gap:4,overflowWrap:'anywhere'}}><strong style={{fontSize:16}}>{reference.productId}</strong><small>消费端口 {reference.portId} · 产品 v{reference.productVersion}</small><small>契约 {reference.contractId} · v{reference.contractVersion}</small></div>
    <div style={{padding:'8px 0',borderTop:'1px solid var(--dsw-alias-border-default,currentColor)'}}><strong style={{fontSize:12}}>下一步：核查业务定义和消费约定</strong></div>
    <div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Button size="sm" variant="primary" onClick={()=>open(reference,'contract')}>打开契约工作区</Button><Button size="sm" variant="outline" onClick={()=>open(reference,'relations')}>查看声明关系</Button><Button size="sm" variant="outline" onClick={()=>open(reference,'quality')}>核查质量规则</Button></div>
    <small>打开时重新授权并校验版本。调查结果不代表复用、修改或数据访问许可。</small>
  </section>
}
/** The native tool row owns its own Session, not whichever Session is currently selected. */
export function ProductPortToolView({phase,block,useDisclosure,openPort,inspect}:ToolCallViewProps & {
  openPort:(reference:PortResultReference,view:'contract'|'relations'|'quality')=>void
}){
  const disclosure=useDisclosure()
  const settled=phase==='result'
  const only=settled&&block.content.length===1?block.content[0]:undefined
  const raw=only?.type==='text'?only.text:undefined
  const stopped=settled&&typeof block.meta==='object'&&block.meta!==null&&'stopped' in block.meta&&block.meta.stopped===true
  const ref=settled&&!block.isError&&!stopped&&block.call?.name==='product_port_resolve'&&raw!==undefined?portResultReference(block.call.argsRaw,raw):undefined
  return <div style={{display:'grid',gap:6}}>
    {ref?<ProductPortCard reference={ref} open={openPort}/>:<span>{settled?'数据产品调查结果不可定位，请检查原始工具记录。':'正在读取数据产品契约…'}</span>}
    <div style={{display:'flex',gap:6}}>{raw!==undefined&&<Button size="sm" variant="ghost" aria-expanded={disclosure.expanded} onClick={disclosure.toggle}>原始工具结果</Button>}{inspect&&<Button size="sm" variant="ghost" onClick={inspect}>查看调用轨迹</Button>}</div>
    {disclosure.expanded&&raw!==undefined&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:240,overflow:'auto'}}>{raw}</pre>}
  </div>
}
