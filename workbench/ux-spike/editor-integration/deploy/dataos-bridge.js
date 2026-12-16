import {init,parseYaml} from './datacontract-editor.es.js'
import {parentOrigin} from './dataos-deployment.js'
const state=document.querySelector('#state'),button=document.querySelector('#return')
let instance,scope
function safeJson(value,depth=0){
 if(depth>100)throw Error('NESTING')
 if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return
 if(Array.isArray(value)){for(const item of value)safeJson(item,depth+1);return}
 if(value&&Object.getPrototypeOf(value)===Object.prototype){for(const item of Object.values(value))safeJson(item,depth+1);return}
 throw Error('NOT_JSON')
}
function submit(){
 if(!scope||!instance)return
 try{
  const yaml=instance.getYaml()
  if(yaml.length>2_000_000)throw Error('SIZE')
  // Upstream parser; reject parse errors and non-JSON values. Host performs independent validation.
  const value=parseYaml(yaml);safeJson(value)
  const documentJson=JSON.stringify(value)
  if(documentJson.length>2_000_000)throw Error('SIZE')
  parent.postMessage({kind:'dataos-editor-candidate-v1',channel:scope.channel,snapshot:scope.snapshot,documentJson},parentOrigin)
  state.textContent='Sent for review · not published'
 }catch{state.textContent='Invalid document; not sent'}
}
function connect(){
 let origin
 try{const u=new URL(parentOrigin);if(u.protocol!=='https:'||u.origin!==parentOrigin||u.origin===location.origin||parent===window)return;origin=u.origin}catch{return}
 const ready=()=>parent.postMessage({kind:'dataos-editor-ready-v1'},origin)
 window.addEventListener('message',event=>{
  if(event.source!==parent||event.origin!==origin)return
  const m=event.data
  if(m?.kind==='dataos-editor-hello-v1'&&!instance){ready();return}
  if(instance||m?.kind!=='dataos-editor-open-v1'||typeof m.channel!=='string'||typeof m.snapshot!=='string'||typeof m.documentJson!=='string'||m.documentJson.length>2_000_000)return
  try{
   scope=m
   instance=init({container:'#editor',mode:'EMBEDDED',locale:'en',yaml:m.documentJson,persistence:'none',showDelete:false,ai:{enabled:false},tests:{enabled:false},showPreview:false,odcsVersions:[{version:'v3.2.0',schema:new URL('./dataos-odcs-schema.json',location.href).href,default:true}],availableViews:['form','diagram','yaml'],onSave:()=>{submit();return false}})
   button.disabled=false;state.textContent='Ready · changes are not saved until returned'
  }catch{scope=undefined;state.textContent='Editor initialization failed'}
 })
 button.addEventListener('click',submit)
 ready()
}
connect()
