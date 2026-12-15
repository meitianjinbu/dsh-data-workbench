'use strict';
const $=id=>document.getElementById(id);
const token=location.hash.slice(1);
history.replaceState(null,'',location.pathname);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n};
const cmd=()=>{const id=crypto.randomUUID();return {commandId:id,idempotencyKey:id}};
let role,selected,cursors={};
async function api(action,request={},method){
 const r=await fetch('/api',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({action,request,method})});
 const data=await r.json();if(!r.ok)throw Error(data.error);return data.result;
}
const op=(method,request)=>api('perform',request,method);
function evidence(value){$('evidence').textContent=JSON.stringify(value,null,2)}
function button(parent,label,fn){
 const b=el('button',label);parent.append(b);b.onclick=async()=>{b.disabled=true;$('notice').textContent='处理中';try{await fn();$('notice').textContent='操作完成'}catch(e){$('notice').textContent='操作未完成：'+e.message}finally{b.disabled=false}};return b
}
function input(parent,label,tag='textarea'){const l=el('label',label),n=el(tag);l.append(n);parent.append(l);return n}
function card(parent,title){const n=el('div',undefined,'card');n.append(el('h2',title));parent.append(n);return n}
async function home(){
 const data=await api('home',{cursors});role=data.role;$('role').textContent=role;$('tasks').replaceChildren();
 for(const s of data.sections){
  $('tasks').append(el('h3',({questions:'待回答问题',proposals:'待审核提案',demands:'需求'})[s.id]||s.id));
  if(!s.items.length)$('tasks').append(el('p','暂无任务'));
  for(const i of s.items)button($('tasks'),i.title||i.question||i.proposalId||i.demandId,()=>openTask(s.id,i)).className='task';
  if(s.nextCursor)button($('tasks'),'下一页',async()=>{cursors[s.id]=s.nextCursor;await home()});
 }
 $('intake').replaceChildren();
 if(data.canSubmit){
  const c=card($('intake'),'提出需求'),message=input(c,'描述业务场景与目标'),materials=input(c,'补充聊天或文档文本（选填）'),files=input(c,'原始 PDF / 截图（选填）','input');
  files.type='file';files.multiple=true;files.accept='application/pdf,image/png,image/jpeg,image/webp';
  let requestId=crypto.randomUUID();
  button(c,'提交需求',async()=>{
   if(!message.value.trim())throw Error('请输入需求');
   const originals=[];let total=0;
   for(const file of files.files){total+=file.size;if(total>8*1024*1024)throw Error('附件超过 8 MiB');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)});originals.push({id:crypto.randomUUID(),name:file.name,mediaType:file.type,data})}
   const result=await op('submit',{requestId,message:message.value,...(materials.value.trim()?{materials:[{id:'context',kind:'TEXT',text:materials.value}]}:{}),...(originals.length?{originals}:{})});evidence(result);requestId=crypto.randomUUID();await home();
  });
 }
}
async function openTask(section,i){
 selected=i;const d=$('detail');d.replaceChildren(el('h1',i.title||i.demandId||'当前任务'));
 if(section==='questions'){
  const q=await op('getCollaboration',{requestId:i.requestId});evidence(q);d.append(el('p',i.question));const answer=input(d,'业务回答');
  button(d,'提交回答',async()=>{if(!answer.value.trim())throw Error('请输入回答');evidence(await op('answerCollaboration',{requestId:i.requestId,subjectRevision:i.subjectRevision,subjectHash:i.subjectHash,answer:answer.value,...cmd()}));await home()});return;
 }
 if(section==='proposals'){
  const proposal=await op('getNativeProposal',{demandId:i.demandId,proposalId:i.proposalId});evidence(proposal);
  const c=card(d,'审核提案');c.append(el('p','请先核对右侧完整提案与版本信息。'));
  button(c,'人工确认',async()=>{if(!confirm('确认当前版本提案？'))return;const p=proposal.proposal??proposal;const req={demandId:i.demandId,proposalId:i.proposalId,subjectHash:p.subjectHash,expectedRevision:i.expectedRevision??i.revision,humanConfirmed:true,...cmd(),...(role==='DATA_OWNER'?{reviewHash:proposal.review?.reviewHash}:{})};evidence(await op(i.operation,req));await home()});return;
 }
 if(i.action==='CLAIM')button(d,'认领需求',async()=>{evidence(await op('advanceDemand',{demandId:i.demandId,expectedRevision:i.revision,next:'ANALYZING',...cmd()}));await home();await openTask('demands',{...i,action:'OPEN'})});
 const state=await op('loadDemandState',{demandId:i.demandId});evidence(state);d.append(el('p','当前状态：'+state.demand.status));
 for(const issue of state.issues??[]){const c=card(d,issue.description??issue.id);c.append(el('p',issue.status));button(c,'查看 Issue 证据',async()=>evidence(await op('listIssueEvidence',{demandId:i.demandId,issueId:issue.id})))}
 if(role==='DATA_BP'&&state.demand.status==='READY_FOR_REVIEW'){
  const c=card(d,'契约基线'),revision=input(c,'草稿版本','input');revision.type='number';revision.value='1';
  button(c,'预览并确认基线',async()=>{const request={demandId:i.demandId,draftRevision:Number(revision.value)};const preview=await op('prepareAgreementBaseline',request);evidence(preview);if(confirm('确认当前契约基线？')){evidence(await op('baselineAgreement',{...request,expectedRevision:state.demand.revision,subjectHash:preview.subjectHash,humanConfirmed:true,...cmd()}));await openTask('demands',i)}});
 }
 if(role==='DATA_BP'&&['BASELINED','HANDED_OFF'].includes(state.demand.status)){
  const delivery=await api('delivery',{demandId:i.demandId});const c=card(d,'交付与消费验收');c.append(el('p',delivery.work.nextAction));
  for(const a of delivery.actions)button(c,a.operation+' '+(a.request.componentId??''),async()=>{let req=a.request;if(a.prepare){const preview=await op(a.prepare,req);evidence(preview);if(!confirm('确认当前版本及证据？'))return;req={...req,subjectHash:preview.subjectHash,humanConfirmed:true}}evidence(await op(a.operation,req));await openTask('demands',i)});
 }
}
$('refresh').onclick=()=>{cursors={};home().catch(e=>$('notice').textContent=e.message)};
if(token)home().catch(e=>$('notice').textContent=e.message);else $('notice').textContent='请使用宿主提供的工作台链接。';
