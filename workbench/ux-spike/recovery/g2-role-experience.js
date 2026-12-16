// G2-01 candidate: build-time extension of REC-05. The archived V5 stays
// unchanged; ?g2-baseline=1 renders the same integrated baseline without this
// presentation delta. All role/case states are synthetic, not authorization.
if(new URLSearchParams(location.search).get('g2-baseline')!=='1'){
roles.acceptance='交付验收';
roleNames.acceptance='验收';
routes.acceptance=['home','inbox','project','fusion','contractStudio','g2Acceptance','products','product','artifacts','activity','status'];
phaseRoutes.acceptance=[...routes.acceptance];
pages.g2Acceptance=['交付验证','Review'];
const g2RoleSelect=$('role');
if(!g2RoleSelect.querySelector('option[value="acceptance"]')){
 const option=document.createElement('option');option.value='acceptance';option.textContent='交付验收';g2RoleSelect.insertBefore(option,g2RoleSelect.querySelector('option[value="ops"]'));
}
const g2Headings={business:'我的业务工作',bp:'需求与承诺',dev:'研发工作',acceptance:'交付验证',ops:'运行保障',gov:'治理工作'};
const g2Labels={business:'业务目标与结果确认',bp:'调查、口径与交付承诺',dev:'实现、变更与专业工具',acceptance:'独立验证与缺陷回退',ops:'事件调查与履约恢复',gov:'标准、权限与可信知识'};
function g2CanVerify(){
 return recovery.project===fx.id&&!!fx.goal&&(fx.route==='reuse'||(fx.agreement&&fc().components.every(([id])=>fx.states[id]==='通过')))&&!fx.consumed;
}
// Keep the original independent fixture expected/actual comparison. Move its
// invocation to the acceptance role; business keeps consumer confirmation.
fxTest=function(){
 if(!fxGuard('acceptance',g2CanVerify(),'需验收角色、可验证实现及当前项目'))return;
 fx.round++;fx.test=fx.fixtureActual===fc().expected?'PASS':'FAIL';
 fxLog('recordConsumptionVerification [fixture]',fx.test+' / authorized:false / acceptance');
 fxRefresh();
};
const g2OldFxRole=fxRoleText;
fxRoleText=function(){
 if(s.role==='acceptance'){
  if(!fx.goal)return '<div class="v4quiet">暂无业务目标，不能生成验收结论。</div>';
  const outcome=fx.test==='PASS'?'通过':fx.test==='FAIL'?'失败':'未验证';
  return fxSection('交付验证','<p class="muted">独立消费样例检查（夹具）；非真实跨引擎或生产验收。</p>'+
   '<div class="fx-diff"><div>独立预期（夹具）<br><strong>'+esc(fc().expected)+'</strong></div><div>当前实现样例<br><strong>'+esc(fx.fixtureActual??'尚无实现证据')+'</strong></div></div>'+
   '<div class="v4task"><strong>验证结果</strong>'+tag(outcome,fx.test==='PASS'?'ok':fx.test==='FAIL'?'bad':'wait')+'</div>'+
   (fx.test==='FAIL'?'<div class="notice error">反例未解决，禁止业务确认与发布。由 BP 定位受影响组件，研发局部修复后重新验证。</div>':'')+
   (g2CanVerify()?fxAct('运行夹具检查','fxTest()'):'<div class="v4quiet">等待实现或当前验收已结束。</div>')+
   b('查看产品与契约','csOpen()'));
 }
 if(s.role==='business'&&!fx.test&&(fx.route==='reuse'||fx.agreement)){
  return '<div class="v4quiet">'+(g2CanVerify()?'验收角色正在核对交付证据。通过后仅需确认业务结果。':'研发处理中；等待可验证的实现。')+'</div>';
 }
 return g2OldFxRole();
};
views.g2Acceptance=()=>'<div class="v4heading"><h1>交付验证</h1>'+tag('模拟')+'</div>'+
 (recovery.project!=='renewal'?fxSection('当前项目','<p>返回该案例的独立验收工作。</p>'+b('继续验证',"go('fusion')",'primary')):
 fxSection('历史续约工作 · 证据边界','<div class="v4task"><strong>研发测试</strong>'+tag(s.test==='pass'?'通过（模拟）':s.test==='fail'?'失败':'未执行')+'</div><p>历史续约工作尚未接入独立验收角色的验证流程。不能将研发测试视为独立验收通过。</p>'+b('选择三案例验证','recoveryShowProjects()')));
// Preserve V5 legacy home and recovery actions for existing roles. For
// acceptance and non-legacy projects derive attention from existing case state,
// never from another case or a second workflow store.
function g2Task(state,id,role){
 const c=fusionCases[id];
 if(!state?.goal)return role==='business'?['表达业务目标','待处理']:['等待业务目标','等待'];
 const ready=state.route==='reuse'||(state.agreement&&c.components.every(([k])=>state.states[k]==='通过'));
 if(state.test==='PASS'&&!g2ProofCurrent(state,id))return role==='acceptance'?['复核失效的交付证据','待复核']:['交付证据失效，等待复验','等待'];
 switch(role){
 case 'business': return state.consumed?['查看消费结果','已确认']:state.test==='PASS'?['确认业务结果','待处理']:state.test==='FAIL'?['等待缺陷修复','等待']:!state.route?['核查复用候选','待处理']:state.questionOpen?['补充必要业务约定','待处理']:!state.agreement&&state.route!=='reuse'&&state.decision&&state.feas?['确认交付承诺','待处理']:['查看交付进展','等待'];
 case 'bp': return state.test==='FAIL'&&ready&&state.route!=='reuse'?['定位受影响组件','待处理']:state.route==='reuse'?['核查复用范围','只读']:!state.answer?['等待业务约定','等待']:!state.decision?['审查证据与专业判断','待处理']:['核对承诺与契约','查看'];
 case 'dev': return state.route==='reuse'?['无需派生研发工作','无需处理']:!state.agreement?state.route&&!state.feas?['并行可行性调查','待处理']:['等待承诺基线','等待']:!ready?['实现或局部修复','待处理']:['查看实现证据','等待'];
 case 'acceptance': return state.consumed?['查看验收结果','已确认']:state.test==='FAIL'?['检查缺陷与复验条件',ready?'待复核':'等待修复']:state.test==='PASS'?['查看验证证据','已验证']:ready?['独立验证交付结果','待处理']:['等待可验证实现','等待'];
 case 'ops': return !state.consumed?['等待消费确认','等待']:state.observed?['核对恢复证据','已核对']:['运行履约调查','待处理'];
 case 'gov': return !state.observed?['等待可信运行证据','等待']:state.knowledge?['查看知识候选','已记录']:['审查知识适用范围','待处理'];
 }
 return ['查看项目','查看'];
}

function g2CaseState(id){
 return recovery.project===id&&fx.id===id?fx:recovery.cases[id];
}
function g2OpenLegacyTask(id){
 if(!taskRows().some(t=>t.id===id&&t.owner===s.role&&t.state==='待处理'))return notify('当前事项不属于此角色或已变化');
 if(recovery.project!=='renewal')recoveryProject('renewal');
 taskOpen(id);
}
function g2LegacyTool(tool){
 if(!(['dev','ops'].includes(s.role)))return notify('当前角色不具备此专业工作区');
 if((s.role==='ops')!==tool.endsWith('ops'))return notify('专业工具与角色不匹配');
 if(recovery.project!=='renewal')recoveryProject('renewal');
 openTool(tool,s.role==='ops'?'incident':'dev');
}
function g2OpenProjectWork(id){
 if(!fusionCases[id])return;
 recoveryProject(id);
}
function g2HomeRows(){
 const items=[];
 for(const t of taskRows().filter(t=>t.owner===s.role)){
  items.push({key:'renewal:'+t.id,project:'续约分析',title:t.title,status:t.state,action:t.state==='待处理'?"g2OpenLegacyTask('"+t.id+"')":"recoveryProject('renewal')",label:t.state==='待处理'?'处理 →':'查看 →',urgent:t.state==='待处理'});
 }
 if(s.role==='acceptance'&&s.baseline){
  items.push({key:'renewal:acceptance',project:'续约分析',title:'历史实现的独立验收尚未接入',status:'待接入',action:"recoveryProject('renewal');go('g2Acceptance')",label:'查看证据边界',urgent:false});
 }
 for(const [id,c] of Object.entries(fusionCases)){
  const state=g2CaseState(id);
  if(!state?.goal)continue; // unstarted demo cases are projects, not assigned work
  const [title,status]=g2Task(state,id,s.role);
  if(status==='无需处理')continue;
  const urgent=status==='待处理'||status==='待复核';
  items.push({key:id+':'+s.role,project:c.name,title,status,action:"g2OpenProjectWork('"+id+"')",label:urgent?'继续处理 →':'查看进展',urgent});
 }
 return items;
}
function g2HomeRow(row){
 return '<article class="v4task" data-g2-work="'+esc(row.key)+'"><span class="v4dot '+(row.urgent?'active':'')+'"></span><div class="taskbody"><strong>'+esc(row.title)+'</strong><small>'+esc(row.project)+'</small></div>'+tag(row.status,row.urgent?'blue':'wait')+b(row.label,row.action,row.urgent?'primary':'')+'</article>';
}
views.home=function(){
 const rows=g2HomeRows(),pending=rows.filter(r=>r.urgent),other=rows.filter(r=>!r.urgent);
 const tools=s.role==='dev'?[['dwdev','DataWorks · 开发'],['flinkdev','Flink · SQL / JAR 开发']]:s.role==='ops'?[['dwops','DataWorks · 运维'],['flinkops','Flink · 作业运维']]:[];
 const action=s.role==='business'?b('＋ 新业务目标',"recoveryProject('renewal');go('delegate')",'primary'):'';
 const restore=personalTabs().length&&tools.length?'<section class="v4section" aria-label="恢复专业工作"><div class="v4sectionhead"><strong>恢复专业工作</strong></div>'+personalTabs().map(t=>'<div class="v4task"><div class="taskbody"><strong>'+esc(t.label)+'</strong><small>'+esc(t.object)+'</small></div>'+tag(t.draft!==null?'未保存':'可恢复')+b('恢复', "recoveryProject('renewal');selectBrowser('"+esc(t.id)+"')")+'</div>').join('')+'</section>':'';
 return '<div class="v4home" data-g2-home><div class="v4heading"><div><h1>'+g2Headings[s.role]+'</h1><p class="muted">'+g2Labels[s.role]+'</p></div>'+action+'</div>'+
 '<section class="v4section" aria-label="待我处理"><div class="v4sectionhead"><strong>待我处理</strong>'+tag(pending.length+' 项')+'</div>'+
 (pending.length?pending.map(g2HomeRow).join(''):'<div class="v4quiet">当前没有需要你处理的已知事项。</div>')+'</section>'+
 (s.focusRequest&&tools.length&&recovery.project==='renewal'?focusBanner():'')+
 (other.length?'<details class="v4section" open><summary>等待、已完成与可查看 · '+other.length+' 项</summary>'+other.map(g2HomeRow).join('')+'</details>':'')+
 (tools.length?'<section class="v4section" aria-label="专业工具"><div class="v4sectionhead"><strong>专业工具</strong>'+tag('模拟工作区')+'</div><div class="actions">'+tools.map(([id,label])=>b(label,"g2LegacyTool('"+id+"')")).join('')+'</div><small class="muted">当前示例对象属于历史续约项目；其他项目的原生对象定位尚未接入。</small></section>':'')+
 restore+
 '<section class="v4section"><div class="v4sectionhead"><strong>项目空间</strong>'+b('查看项目目录 →','recoveryShowProjects()')+'</div><p class="muted tiny">按目标、领域或项目进入，不把未启动的演示案例计作待办。</p></section>'+
 '<p class="muted tiny">模拟角色与工作清单 · 未连接企业授权或真实分配服务</p></div>';
};
// Reuse original navigation buttons and shortcuts. Only the global group is
// stable; the project context remains in the breadcrumb/work view.
const g2OldNav=recoveryNav;
recoveryNav=function(){
 g2OldNav();
 const nav=$('nav'),sub=nav.querySelector('.recovery-subnav');
 const label=sub?.querySelector('.recovery-worklabel');if(label)label.textContent='当前项目工作';
 if(sub&&s.role==='acceptance'&&recovery.project==='renewal'){
  const entry=document.createElement('button');entry.className='navbtn'+(s.page==='g2Acceptance'?' active':'');entry.type='button';entry.textContent='交付验证';entry.onclick=()=>go('g2Acceptance');sub.prepend(entry);
 }
 const group=document.createElement('div');group.dataset.g2Global='';group.setAttribute('role','group');group.setAttribute('aria-label','全局工作空间');
 for(const child of [...nav.children]){if(child===sub||child.classList.contains('navfoot'))break;group.append(child)}
 // Decorative symbols are not part of the accessible navigation names.
 for(const icon of group.querySelectorAll('button > span:first-child'))icon.setAttribute('aria-hidden','true');
 nav.prepend(group);
};

/* G2-02/03: scoped collaboration and manual professional control.
 * Project cases are fixture-only; existing legacy native tabs stay in renewal.
 * No fake external target resolution or enterprise authorization. */
const g2LegacyThreadKey=threadKey;
function g2CaseContext(){
 return ['fusion','contractStudio'].includes(s.page)&&recovery.project===fx.id&&!!fusionCases[fx.id];
}
threadKey=function(){
 return recovery.project==='renewal'?g2LegacyThreadKey():'case:'+recovery.project+':'+s.role;
};
const g2LegacySend=sendRail;
sendRail=function(){
 if(!g2CaseContext()){
  if(recovery.project!=='renewal')return notify('请进入对应项目工作后再委托');
  return g2LegacySend();
 }
 if(s.page!=='fusion')return notify('契约编辑使用当前字段协作入口');
 const input=$('aiinput'),value=input?.value.trim();
 if(!value)return;
 const key=threadKey();
 s.threads[key]??=[];
 s.threads[key].push({who:'user',text:value},{who:'ai',text:'已记录当前项目的协作指令（模拟）。尚未执行调查或修改；可继续处理现有工作。'});
 delete recovery.drafts['ai:'+key];
 input.value='';
 save();recoverySave();render();
};
function g2ToggleCaseRail(){
 if(!g2CaseContext()||s.page!=='fusion')return;
 recoveryCapture();s.rail=!s.rail;save();render();
}
function g2CaseRail(){
 if(!g2CaseContext()||s.page!=='fusion')return;
 const crumb=$('crumb'),toggle=document.createElement('button');
 toggle.type='button';toggle.className='smallbtn';toggle.textContent=s.rail?'隐藏 AI 协作':'AI 协作';
 toggle.setAttribute('aria-expanded',String(s.rail));toggle.onclick=g2ToggleCaseRail;crumb.append(toggle);
 const rail=$('rail');rail.classList.toggle('hidden',!s.rail);
 const key=threadKey();
 // The inherited msg(tool:true) contains a fixed renewal-source explanation.
 // Case receipts use ordinary messages and never assert retrieved evidence.
 rail.innerHTML='<div class="row between"><h3>✦ AI 协作</h3><button class="smallbtn" onclick="g2ToggleCaseRail()" aria-label="隐藏 AI 协作">×</button></div>'+
  '<div class="contextchip" data-g2-ai-context>'+esc(fc().name)+' · '+esc(roleNames[s.role])+'</div>'+
  '<div class="railmsgs" aria-label="当前项目协作记录">'+(s.threads[key]||[]).map(m=>msg({who:m.who,text:m.text})).join('')+'</div>'+
  '<div class="composer"><textarea id="aiinput" aria-label="当前项目 AI 指令" placeholder="针对当前项目询问或委托…"></textarea><div class="row between"><small>模拟 · 未执行工具</small><button class="primary send" onclick="sendRail()">发送</button></div></div>';
 const input=$('aiinput');
 input.value=recovery.drafts['ai:'+key]?.value||'';
 input.addEventListener('input',()=>{
  if(!g2CaseContext()||threadKey()!==key)return;
  if(input.value)recovery.drafts['ai:'+key]={value:input.value};else delete recovery.drafts['ai:'+key];
  recoverySave();
 });
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendRail()}});
}
function g2ToolAllowed(tool){
 return !!toolsV2[tool]&&((s.role==='dev'&&tool.endsWith('dev'))||(s.role==='ops'&&tool.endsWith('ops')));
}
const g2OldPersonalTabs=personalTabs;
personalTabs=function(){return g2OldPersonalTabs().filter(t=>g2ToolAllowed(t.tool))};
const g2OldNewBrowser=newBrowser;
newBrowser=function(tool,object,ret,activate,duplicate){
 if(recovery.project!=='renewal'||!g2ToolAllowed(tool)){
  notify('当前项目未接入该专业对象，或工具与角色不匹配');return;
 }
 return g2OldNewBrowser(tool,object,ret,activate,duplicate);
};
const g2OldSelectBrowser=selectBrowser;
selectBrowser=function(id){
 if(recovery.project!=='renewal'||!personalTabs().some(t=>t.id===id))return notify('请恢复所属项目和角色的专业标签');
 return g2OldSelectBrowser(id);
};
openBrowserMenu=function(){
 if(recovery.project!=='renewal'||!['dev','ops'].includes(s.role))return notify('当前项目尚未接入专业对象');
 modal('打开专业页面','<div class="v4menu">'+Object.entries(toolsV2).filter(([id])=>g2ToolAllowed(id)).map(([id,v])=>b(v[0]+' · '+v[1],"closeModal();newBrowser('"+id+"',null,'"+(s.role==='ops'?'incident':'dev')+"',true,true)")).join('')+'</div>');
};
const g2OldRequestFocus=requestFocus,g2OldAcceptFocus=acceptFocus;
requestFocus=function(tool,object,label,version){
 if(recovery.project!=='renewal'||!g2ToolAllowed(tool))return notify('定位目标尚未接入当前项目或角色');
 if(s.focusRequest&&s.focusRequest.owner!==s.role)return notify('另一角色仍有待处理定位建议');
 // The inherited auto-focus checks browser drafts but not the internal SQL
 // editor. Temporarily enforce suggest when that editor has unsaved input.
 const policy=s.focusPolicy;
 if(s.internalDraft!==null&&s.internalDraft!==undefined)s.focusPolicy='suggest';
 try{return g2OldRequestFocus(tool,object,label,version)}finally{s.focusPolicy=policy;save()}
};
acceptFocus=function(){
 const f=s.focusRequest;
 if(!f||f.owner!==s.role||recovery.project!=='renewal'||!g2ToolAllowed(f.tool))return notify('定位建议不属于当前项目或角色');
 return g2OldAcceptFocus();
};
const g2OldDismissFocus=dismissFocus;
dismissFocus=function(){
 if(recovery.project!=='renewal'||s.focusRequest?.owner!==s.role)return;
 return g2OldDismissFocus();
};


/* G2-04/05: exact fixture evidence binding, not a new release authority.
 * Reuse existing case/contract state. Content snapshots are exact serialized
 * fixture references, not cryptographic hashes or actual production receipts. */
const g2OldRoleSwitch=switchRole;
switchRole=function(r){
 const preserve=recovery.project!=='renewal'&&s.page==='fusion'&&s.rail;
 g2OldRoleSwitch(r);
 if(preserve&&s.page==='fusion'&&recovery.project===fx.id){
  s.rail=true;save();render();
 }
};
function g2ContractSnapshot(state,id){
 const c=state.contract;
 return c?JSON.stringify({caseId:id,revision:c.revision,product:c.product,contract:c.contract}):null;
}
function g2Subject(state,id){
 const document=state.route==='reuse'?fusionCases[id].existing:g2ContractSnapshot(state,id);
 if(!document)return null;
 return JSON.stringify({id,route:state.route,goal:state.goal,answer:state.answer,document});
}
function g2Implementation(state,id){
 const subject=g2Subject(state,id);
 return subject?JSON.stringify({subject,states:state.states,actual:state.fixtureActual,round:state.round}):null;
}
function g2BaselineCurrent(state,id){
 const subject=g2Subject(state,id);
 return !!subject&&state.g2Baseline?.subject===subject;
}
function g2ProofCurrent(state,id){
 const implementation=g2Implementation(state,id);
 return g2BaselineCurrent(state,id)&&!!implementation&&state.test==='PASS'&&state.g2Proof?.result==='PASS'&&state.g2Proof?.implementation===implementation;
}
function g2ObservationCurrent(state,id){
 return g2ProofCurrent(state,id)&&state.consumed&&state.observed&&state.g2Observation?.implementation===state.g2Proof.implementation;
}
const g2OldValidate=csValidate,g2OldReview=csReview;
function g2HasFieldDraft(){
 recoveryCapture();
 return Object.keys(recovery.drafts).some(k=>k.startsWith(fx.id+':bp:'));
}
csValidate=function(){
 if(!g2CaseContext()||!csCanEdit()||g2HasFieldDraft())return notify('请先保存或放弃当前契约草稿');
 return g2OldValidate();
};
csReview=function(){
 if(!g2CaseContext()||!csCanEdit()||g2HasFieldDraft()||!csCheck?.ok||!recoveryEvidenceCurrent(csCheck))return notify('需当前无未保存草稿且校验通过');
 g2OldReview();
 const c=cs();
 if(c.reviewed===c.revision){
  c.g2Review={snapshot:g2ContractSnapshot(fx,fx.id),fixture:true};
  render();
 }
};
const g2OldConfirm=fxConfirm,g2OldRoute=fxRoute;
fxConfirm=function(){
 if(!g2CaseContext()||s.role!=='business'||fx.agreement)return notify('需当前业务确认工作');
 const c=cs();
 if(c.reviewed!==c.revision||c.g2Review?.snapshot!==g2ContractSnapshot(fx,fx.id))return notify('契约内容或审查证据已变化，需重新核对');
 g2OldConfirm();
 if(fx.agreement){fx.g2Baseline={subject:g2Subject(fx,fx.id),fixture:true};render()}
};
fxRoute=function(route){
 if(!g2CaseContext())return;
 g2OldRoute(route);
 if(s.role==='business'&&route==='reuse'&&fx.route==='reuse'&&!fx.g2Baseline){
  // A reuse candidate is only the fixture reference, not a published asset grant.
  fx.g2Baseline={subject:g2Subject(fx,fx.id),fixture:true};render();
 }
};
const g2OldBuild=fxBuild,g2OldInvalidate=fxInvalidate;
function g2ClearProof(){
 fx.g2Proof=null;fx.g2Observation=null;fx.g2Knowledge=null;
}
fxBuild=function(){
 if(!g2CaseContext()||!g2BaselineCurrent(fx,fx.id))return notify('当前承诺已变化或缺少版本依据');
 if(s.role==='dev'&&fx.agreement&&Object.values(fx.states).some(x=>x==='待验证'||x==='失效'))g2ClearProof();
 return g2OldBuild();
};
fxInvalidate=function(){
 if(!g2CaseContext())return;
 if(s.role==='bp'&&fx.test==='FAIL'&&Object.values(fx.states).every(x=>x==='通过'))g2ClearProof();
 return g2OldInvalidate();
};
fxTest=function(){
 if(!fxGuard('acceptance',g2CanVerify(),'需验收角色、可验证实现及当前项目'))return;
 const result=fx.fixtureActual===fc().expected?'PASS':'FAIL';
 if(result==='PASS'&&!g2BaselineCurrent(fx,fx.id)){
  fx.test=null;g2ClearProof();render();return notify('缺少当前版本的承诺证据，不能确认通过');
 }
 fx.round++;fx.test=result;
 fx.g2Proof={result,implementation:g2Implementation(fx,fx.id),fixture:true};
 fxLog('recordConsumptionVerification [fixture]',result+' / authorized:false / acceptance');fxRefresh();
};
const g2OldAccept=fxAccept,g2OldObserve=fxObserve,g2OldGov=fxGov,g2OldPublish=csPublish;
fxAccept=function(){
 if(!g2CaseContext()||!g2ProofCurrent(fx,fx.id))return notify('当前版本缺少有效独立验证证据');
 return g2OldAccept();
};
fxObserve=function(){
 if(!g2CaseContext()||!g2ProofCurrent(fx,fx.id))return notify('交付证据失效，不能核对履约');
 const before=fx.observed;g2OldObserve();
 if(!before&&fx.observed){fx.g2Observation={implementation:fx.g2Proof.implementation,fixture:true};render()}
};
fxGov=function(){
 if(!g2CaseContext()||!g2ObservationCurrent(fx,fx.id))return notify('缺少当前版本的运行观测证据');
 const before=fx.knowledge;g2OldGov();
 if(!before&&fx.knowledge){fx.g2Knowledge={implementation:fx.g2Proof.implementation,fixture:true};render()}
};
csPublish=function(){
 if(!g2CaseContext()||!g2ObservationCurrent(fx,fx.id)||!fx.knowledge||fx.g2Knowledge?.implementation!==fx.g2Proof.implementation)return notify('当前版本的验收、观测或知识审查证据不足');
 return g2OldPublish();
};
function g2EvidenceRows(){
 const c=fx.contract,review=!!c&&c.reviewed===c.revision&&c.g2Review?.snapshot===g2ContractSnapshot(fx,fx.id);
 const proof=g2ProofCurrent(fx,fx.id),observed=g2ObservationCurrent(fx,fx.id);
 return [['契约审查',fx.route==='reuse'?'引用夹具':review?'当前候选已审查':'待审查或失效'],['交付承诺',g2BaselineCurrent(fx,fx.id)?'当前版本已绑定':'缺少或已失效'],['独立消费验证',proof?'当前实现通过（夹具）':fx.test==='FAIL'?'失败 · 阻断交付':fx.test==='PASS'?'证据已失效':'待验证'],['业务消费确认',fx.consumed&&proof?'已确认':'未确认或证据失效'],['运行观测',observed?'已核对（夹具）':'待核对或失效'],['知识适用范围',observed&&fx.knowledge&&fx.g2Knowledge?.implementation===fx.g2Proof?.implementation?'已审查（夹具）':'待审查或失效']];
}
function g2EvidencePanel(){
 return '<section class="cs-detail" aria-label="版本关联证据"><strong>交付证据链</strong><p class="muted tiny">当前案例 '+esc(fx.id)+' · '+(fx.contract?'候选修订 '+esc(fx.contract.revision):'引用夹具')+'。以下为模拟证据，不是生产授权、真实运行观测或实际血缘。</p>'+
  g2EvidenceRows().map(([label,value])=>'<div class="v4task"><div class="taskbody"><strong>'+label+'</strong><small>'+esc(value)+'</small></div></div>').join('')+'</section>';
}
const g2OldStudio=views.contractStudio;
views.contractStudio=function(){
 const html=g2OldStudio();
 return csView==='life'?html.replace('</main>',g2EvidencePanel()+'</main>'):html;
};
const g2OldRoleTextEvidence=fxRoleText;
fxRoleText=function(){
 if(s.role==='business'&&fx.test==='PASS'&&!g2ProofCurrent(fx,fx.id))
  return fxSection('交付证据已失效','<div class="notice error">当前版本或实现已变化，需重新进行独立验证。不能确认消费结果。</div>');
 return g2OldRoleTextEvidence()+(s.role==='acceptance'||s.role==='ops'||s.role==='gov'?g2EvidencePanel():'');
};


/* G2-04 version evolution: retain previous release and its evidence as a
 * historical fixture, then create an explicitly unapproved successor.
 * This is not a production publishing service or a version policy. */
function g2CanStartVersion(){
 const c=fx.contract;
 return g2CaseContext()&&s.role==='bp'&&!!c?.publication&&
 c.publication.revision===c.revision&&c.publication.version===c.contract.version&&
 c.reviewed===c.revision&&c.g2Review?.snapshot===g2ContractSnapshot(fx,fx.id)&&
 g2ObservationCurrent(fx,fx.id)&&fx.knowledge&&fx.g2Knowledge?.implementation===fx.g2Proof?.implementation;
}
function g2NextVersion(){
 const v=fx.contract?.contract.version;
 const m=/^(\d+)\.(\d+)\.(\d+)$/.exec(v||'');
 if(!m||!m.slice(1).every(x=>Number.isSafeInteger(Number(x))))return '';
 const patch=Number(m[3])+1;
 return Number.isSafeInteger(patch)?m[1]+'.'+m[2]+'.'+patch:'';
}
function g2StartVersion(){
 if(!g2CanStartVersion())return notify('需 BP 和当前已发布版本的完整有效证据');
 if(g2HasFieldDraft())return notify('先处理未保存草稿');
 const next=g2NextVersion(),c=cs();
 if(!next||c.product.version!==c.contract.version||(fx.g2Releases||[]).some(r=>r.version===next))return notify('版本不符合当前夹具的后继规则');
 // Retain independent deep copies; never mutate the previous published data.
 fx.g2Releases??=[];
 if(fx.g2Releases.some(r=>r.version===c.contract.version))return notify('历史版本已存在，不能覆盖');
 fx.g2Releases.push(structuredClone({version:c.contract.version,revision:c.revision,document:c,baseline:fx.g2Baseline,proof:fx.g2Proof,observation:fx.g2Observation,knowledge:fx.g2Knowledge,consumed:fx.consumed,states:fx.states,actual:fx.fixtureActual,fixture:true}));
 const candidate=structuredClone(c);
 candidate.revision++;candidate.product.version=next;candidate.contract.version=next;
 candidate.product.outputPorts=candidate.product.outputPorts.map(p=>p.contractId===c.contract.id&&p.version===c.contract.version?{...p,version:next}:p);
 candidate.reviewed=null;candidate.publication=null;candidate.g2Review=null;
 candidate.events=['从已发布版本 '+c.contract.version+' 创建后继候选 '+next+'（夹具）'];
 fx.contract=candidate;fx.agreement=false;fx.states={};fx.test=null;fx.fixtureActual=null;
 fx.consumed=false;fx.observed=false;fx.knowledge=false;fx.g2Baseline=null;g2ClearProof();
 csCheck=null;csProposal=null;csMessage='后继候选未审查；历史版本及证据保留。';
 csView='life';fxLog('successor candidate [fixture]',c.contract.version+' → '+next);render();
}
function g2VersionHistory(){
 const c=fx.contract;
 if(!c)return '';
 const history=(fx.g2Releases||[]).map((r,i)=>
 '<div class="v4task"><div class="taskbody"><strong>'+esc(r.version)+'</strong><small>历史发布 · 修订 '+esc(r.revision)+' · 只读夹具</small></div>'+b('查看历史证据',"g2ReadRelease("+i+")")+'</div>').join('');
 return '<section class="cs-detail" aria-label="契约版本历史"><strong>契约版本</strong><div class="v4task"><div class="taskbody"><strong>'+esc(c.contract.version)+'</strong><small>当前文档 · 修订 '+esc(c.revision)+'</small></div>'+tag(c.publication?'模拟发布':'候选')+'</div>'+
 (g2CanStartVersion()&&g2NextVersion()?b('创建后继候选 '+esc(g2NextVersion()),'g2StartVersion()','primary'):'')+
 history+'<small class="muted">版本规则为夹具示例；历史版本保留，不代表真实生产发布或流量切换。</small></section>';
}
function g2ReadRelease(index){
 if(!g2CaseContext()||s.page!=='contractStudio')return;
 const r=fx.g2Releases?.[index];if(!r)return;
 modal('历史版本 '+esc(r.version),'<p>历史发布夹具 · 只读，不可作为当前候选证据。</p><div class="cs-detail"><strong>契约与产品</strong><pre class="cs-code">'+esc(JSON.stringify({product:r.document.product,contract:r.document.contract},null,2))+'</pre></div><div class="cs-detail"><strong>历史证据</strong><p>独立验证：'+esc(r.proof?.result||'无')+' · 消费：'+(r.consumed?'已确认':'未确认')+' · 观测：'+(r.observation?'已记录':'无')+' · 知识：'+(r.knowledge?'已记录':'无')+'</p></div>');
}
const g2StudioWithEvidence=views.contractStudio;
views.contractStudio=function(){
 const html=g2StudioWithEvidence();
 return csView==='life'?html.replace('</main>',g2VersionHistory()+'</main>'):html;
};

const g2OldRender=render;
render=function(){
 g2OldRender();
 if(s.page==='g2Acceptance'||(recovery.project!=='renewal'&&!g2CaseContext()))$('rail').classList.add('hidden');
 if(s.page==='home')$('headcount').textContent=g2HomeRows().filter(r=>r.urgent).length;
 if(g2CaseContext()&&s.page==='fusion')g2CaseRail();
};
render();
}
