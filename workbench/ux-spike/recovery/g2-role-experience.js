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
 if(state.answer&&state.route!=='reuse'&&!state.agreement&&!g2SupportedChoice(state,id))return role==='bp'?['补充专业调查证据','待处理']:['等待可核对的业务约定证据','等待'];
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

function g2HomeDecision(state,id,role){
 const c=fusionCases[id],proof=g2ProofCurrent(state,id);
 if(state.test==='PASS'&&!proof)return ['当前交付证据与实现不一致','原通过结果已失效，需重新核对'];
 switch(role){
 case 'business':
  return state.test==='PASS'&&proof?['需要你判断结果是否符合业务目标','当前版本独立夹具验证通过']:state.questionOpen?['只需补充必要业务约定','已有目标，专业调查由 BP 承担']:!state.route?['确认希望解决的业务结果','已有目标，复用候选尚未确定']:['核对交付承诺是否满足目标','已有业务约定；候选审查及可行性需核对'];
 case 'bp':
  return state.test==='FAIL'?['定位受影响组件，避免全面返工','当前实现未通过独立验证']:!g2SupportedChoice(state,id)?['补充证据或请业务纠正','当前业务约定缺少夹具支持']:['完成专业判断，不让业务补技术方案','业务约定：'+state.answer+'；实际来源仍待调查'];
 case 'dev':
  return !state.agreement?['评估可行性，不提前实施','业务目标已记录，承诺尚未冻结']:['实现当前承诺或局部修复','组件待验证/失效：'+Object.values(state.states).filter(x=>x==='待验证'||x==='失效').length];
 case 'acceptance':
  return state.test==='FAIL'?['核查反例及复验条件','当前 SQL 夹具结果失败']:['独立判断实现是否符合承诺','实现样例可验证；未取得当前通过回执'];
 case 'ops':
  return ['核对运行异常是否影响消费结果',g2RunFixtures[id].signal+'（案例夹具）'];
 case 'gov':
  return ['审查知识是否可在当前情境引用',g2ObservationCurrent(state,id)?'当前运行观测夹具有效':'运行观测缺失或失效'];
 }
 return ['继续当前工作','当前案例已有工作记录'];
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
  items.push({key:id+':'+s.role,project:c.name,title,status,action:"g2OpenProjectWork('"+id+"')",label:urgent?'继续处理 →':'查看进展',urgent,...(urgent?{decision:g2HomeDecision(state,id,s.role),goal:state.goal}:{})});
 }
 return items;
}
function g2HomeRow(row){
 if(row.urgent&&row.decision)return '<article class="g2-decision-card" data-g2-decision data-g2-work="'+esc(row.key)+'"><div class="g2-decision-top"><small>'+esc(row.project)+'</small>'+tag(row.status,'blue')+'</div><strong class="g2-decision-title">'+esc(row.title)+'</strong><p class="g2-decision-goal">'+esc(row.goal)+'</p><dl><dt>为什么需要我</dt><dd>'+esc(row.decision[0])+'</dd><dt>当前依据</dt><dd>'+esc(row.decision[1])+'</dd></dl><div class="g2-decision-actions">'+b(row.label,row.action,'primary')+'</div></article>';
 return '<article class="v4task" data-g2-work="'+esc(row.key)+'"><span class="v4dot '+(row.urgent?'active':'')+'"></span><div class="taskbody"><strong>'+esc(row.title)+'</strong><small>'+esc(row.project)+'</small></div>'+tag(row.status,row.urgent?'blue':'wait')+b(row.label,row.action,row.urgent?'primary':'')+'</article>';
}
views.home=function(){
 const rows=g2HomeRows(),pending=rows.filter(r=>r.urgent),other=rows.filter(r=>!r.urgent);
 const tools=s.role==='dev'?[['dwdev','DataWorks · 开发'],['flinkdev','Flink · SQL / JAR 开发']]:s.role==='ops'?[['dwops','DataWorks · 运维'],['flinkops','Flink · 作业运维']]:[];
 const action=s.role==='business'?b('＋ 新业务目标',"recoveryProject('renewal');go('delegate')",'primary'):'';
 const restore=personalTabs().length&&tools.length?'<section class="v4section" aria-label="恢复专业工作"><div class="v4sectionhead"><strong>恢复专业工作</strong></div>'+personalTabs().map(t=>'<div class="v4task"><div class="taskbody"><strong>'+esc(t.label)+'</strong><small>'+esc(t.object)+'</small></div>'+tag(t.draft!==null?'未保存':'可恢复')+b('恢复', "recoveryProject('renewal');selectBrowser('"+esc(t.id)+"')")+'</div>').join('')+'</section>':'';
 return '<div class="v4home" data-g2-home><div class="v4heading"><div><h1>'+g2Headings[s.role]+'</h1><p class="muted">'+g2Labels[s.role]+'</p></div>'+action+'</div>'+
 '<section class="v4section" aria-label="待我处理"><div class="v4sectionhead"><strong>待我处理</strong>'+tag(pending.length+' 项')+'</div>'+
 (pending.length?'<div class="g2-decision-grid">'+pending.map(g2HomeRow).join('')+'</div>':'<div class="v4quiet">当前没有需要你处理的已知事项。</div>')+'</section>'+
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
 return g2BaselineCurrent(state,id)&&!!implementation&&state.test==='PASS'&&state.g2Proof?.result==='PASS'&&state.g2Proof?.implementation===implementation&&g2SqlReceiptValid(state.g2Proof.sql,id,'correct',g2Implementation({...state,round:state.round-1},id),state.round)&&state.g2Proof.sql.pass===true;
}

const g2RunFixtures={
 A01:{signal:'任务运行正常，消费清单缺少客户',impact:'销售可能遗漏需要干预的客户',declared:'合同明细 → 客户风险指标 → 销售看板',observed:'固定样例：C002 风险结果恢复',check:'对照客户粒度与业务消费样例',scope:'销售客户级；不推广至财务合同级'},
 A02:{signal:'Flink Running，迟到订单未补齐',impact:'实时告警与 T+1 核对可能不一致',declared:'Paimon 明细 → Flink 指标 → 告警；批量对账独立',observed:'固定样例：窗口订单数恢复为 98',check:'核对事件时间、重复与迟到样例；实际运行血缘未接入',scope:'当前窗口及迟到事件夹具；不推广至其他窗口或引擎'},
 A03:{signal:'审批成功，但平台策略未生效',impact:'合作方可能看到不应访问的字段',declared:'风险数据与策略 → 受控消费端口',observed:'固定样例：合作方联系方式访问被拒绝',check:'核对脱敏字段与合作方范围；实际权限网关未接入',scope:'仅当前案例内受控风险等级；禁止跨项目传播'}
};
function g2ObservationRecord(state,id){
 const f=g2RunFixtures[id];
 return {caseId:id,implementation:state.g2Proof?.implementation,signal:f.signal,declared:f.declared,observed:f.observed,check:f.check,source:'case fixture',fixture:true,authorized:false};
}
function g2KnowledgeCurrent(state,id){
 const k=state.g2Knowledge;
 return g2ObservationCurrent(state,id)&&state.knowledge===true&&!!k&&k.caseId===id&&k.implementation===state.g2Proof.implementation&&k.observation===JSON.stringify(state.g2Observation)&&k.scope===g2RunFixtures[id].scope&&k.fixture===true&&k.authorized===false;
}

function g2ObservationCurrent(state,id){
 return g2ProofCurrent(state,id)&&state.consumed&&state.observed&&state.g2Observation?.implementation===state.g2Proof.implementation&&JSON.stringify(state.g2Observation)===JSON.stringify(g2ObservationRecord(state,id));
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
 fx.g2Proof=null;fx.g2Observation=null;fx.g2Knowledge=null;fx.g2AcceptanceError=null;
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
let g2AcceptanceRequest=0;
let g2AcceptancePending=null;
function g2AcceptanceCandidate(state,id){
 const c=fusionCases[id];
 if(state.fixtureActual===c.expected)return 'correct';
 if(state.fixtureActual===c.actual)return 'incorrect';
 return null;
}
function g2SqlReceiptValid(e,id,candidate,binding,attempt){
 return !!e&&e.fixture===true&&e.authorized===false&&e.engine==='SQLite'&&e.caseId===id&&e.candidate===candidate&&e.binding===binding&&e.attempt===attempt&&
 typeof e.pass==='boolean'&&typeof e.columnsMatch==='boolean'&&typeof e.rowsMatch==='boolean'&&e.pass===(e.columnsMatch&&e.rowsMatch)&&
 Number.isSafeInteger(e.expectedRows)&&e.expectedRows>=0&&Number.isSafeInteger(e.actualRows)&&e.actualRows>=0&&
 Array.isArray(e.expectedColumns)&&Array.isArray(e.actualColumns)&&e.expectedColumns.every(x=>typeof x==='string')&&e.actualColumns.every(x=>typeof x==='string');
}
fxTest=async function(){
 if(!fxGuard('acceptance',g2CanVerify(),'需验收角色、可验证实现及当前项目'))return;
 const id=fx.id,candidate=g2AcceptanceCandidate(fx,id),binding=g2Implementation(fx,id);
 if(!candidate||!binding){fx.test=null;g2ClearProof();fx.g2AcceptanceError='缺少可执行夹具映射';render();return;}
 if(candidate==='correct'&&!g2BaselineCurrent(fx,id)){
  fx.test=null;g2ClearProof();fx.g2AcceptanceError='缺少当前版本的承诺证据，不能确认通过';render();return;
 }
 if(g2AcceptancePending?.id===id&&g2AcceptancePending.binding===binding)return;
 const request=++g2AcceptanceRequest,attempt=fx.round+1,subject=fx;
 g2AcceptancePending={id,request,binding};
 fx.test=null;g2ClearProof();fx.g2AcceptanceError=null;render();
 const current=()=>request===g2AcceptanceRequest&&g2CaseContext()&&s.role==='acceptance'&&fx===subject&&fx.id===id&&g2CanVerify()&&binding===g2Implementation(fx,id);
 try{
  const response=await fetch('/spike/recovery-acceptance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({caseId:id,candidate,binding,attempt})});
  if(!response.ok)throw Error('UNAVAILABLE');
  const e=await response.json();
  if(!current())return;
  if(!g2SqlReceiptValid(e,id,candidate,binding,attempt))throw Error('INVALID_RECEIPT');
  const result=candidate==='correct'&&e.pass&&g2BaselineCurrent(fx,id)?'PASS':'FAIL';
  fx.round=attempt;fx.test=result;
  fx.g2Proof={result,implementation:g2Implementation(fx,id),fixture:true,sql:e};
  fxLog('recordConsumptionVerification [fixture]',result+' / SQLite / authorized:false / acceptance');
 }catch{
  if(current()){fx.test=null;g2ClearProof();fx.g2AcceptanceError='独立 SQL 验证不可用或回执不匹配，不能确认通过。';}
 }finally{
  if(g2AcceptancePending?.request===request){g2AcceptancePending=null;render();}
 }
};
const g2OldAccept=fxAccept,g2OldObserve=fxObserve,g2OldGov=fxGov,g2OldPublish=csPublish;
fxAccept=function(){
 if(!g2CaseContext()||!g2ProofCurrent(fx,fx.id))return notify('当前版本缺少有效独立验证证据');
 return g2OldAccept();
};
fxObserve=function(){
 if(!g2CaseContext()||!g2ProofCurrent(fx,fx.id))return notify('交付证据失效，不能核对履约');
 const before=fx.observed;g2OldObserve();
 if(!before&&fx.observed){fx.g2Observation=g2ObservationRecord(fx,fx.id);render()}
};
fxGov=function(){
 if(!g2CaseContext()||!g2ObservationCurrent(fx,fx.id))return notify('缺少当前版本的运行观测证据');
 const before=fx.knowledge;g2OldGov();
 if(!before&&fx.knowledge){fx.g2Knowledge={caseId:fx.id,implementation:fx.g2Proof.implementation,observation:JSON.stringify(fx.g2Observation),scope:g2RunFixtures[fx.id].scope,fixture:true,authorized:false};render()}
};
csPublish=function(){
 if(!g2CaseContext()||!g2KnowledgeCurrent(fx,fx.id))return notify('当前版本的验收、观测或知识审查证据不足');
 return g2OldPublish();
};
function g2EvidenceRows(){
 const c=fx.contract,review=!!c&&c.reviewed===c.revision&&c.g2Review?.snapshot===g2ContractSnapshot(fx,fx.id);
 const proof=g2ProofCurrent(fx,fx.id),observed=g2ObservationCurrent(fx,fx.id);
 return [['契约审查',fx.route==='reuse'?'引用夹具':review?'当前候选已审查':'待审查或失效'],['交付承诺',g2BaselineCurrent(fx,fx.id)?'当前版本已绑定':'缺少或已失效'],['独立消费验证',proof?'当前实现通过（夹具）':fx.test==='FAIL'?'失败 · 阻断交付':fx.test==='PASS'?'证据已失效':'待验证'],['业务消费确认',fx.consumed&&proof?'已确认':'未确认或证据失效'],['运行观测',observed?'已核对（夹具）':'待核对或失效'],['知识适用范围',g2KnowledgeCurrent(fx,fx.id)?'已审查（夹具）':'待审查或失效']];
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
 g2KnowledgeCurrent(fx,fx.id);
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


/* G2 attack pack 1: business correction and decision evidence boundaries.
 * Use the existing case/contract state, not a new workflow or simulated AI
 * research service. Only the first fixture option has an independent oracle. */
function g2SupportedChoice(state,id){
 return state.answer===fusionCases[id].options[0];
}
function g2CanCorrect(){
 return g2CaseContext()&&s.page==='fusion'&&s.role==='business'&&!!fx.goal&&!!fx.route&&fx.route!=='reuse'&&!!fx.answer&&!fx.agreement&&!fx.consumed;
}
function g2CorrectionForm(){
 if(!g2CanCorrect())return;
 modal('纠正业务约定','<p class="muted">仅说明业务目标或约定哪里不准确；由 BP 重新调查。原有目标、已填写内容及候选文档不会被删除。</p><label>纠正原因<textarea id="g2CorrectionReason" aria-label="纠正原因" rows="3" maxlength="2000"></textarea></label><div class="actions">'+b('提交纠正','g2Correct()','primary')+b('取消','closeModal()')+'</div>');
}
function g2Correct(){
 if(!g2CanCorrect())return notify('仅当前未冻结业务承诺可纠正');
 const reason=$('g2CorrectionReason')?.value.trim();
 if(!reason||reason.length>2000)return notify('请输入纠正原因');
 const c=fx.contract;
 // Keep the original candidate and its audit history; invalidate the review
 // even if the document content has not changed, since business intent did.
 fx.g2Corrections??=[];
 fx.g2Corrections.push(structuredClone({reason,answer:fx.answer,decision:fx.decision,feas:fx.feas,review:c?.g2Review??null,revision:c?.revision??null,fixture:true}));
 fx.decision=false;fx.feas=false;fx.g2Investigation=null;fx.g2Baseline=null;fx.test=null;g2ClearProof();
 if(c){c.revision++;c.reviewed=null;c.g2Review=null;csLog('业务纠正，原候选保留，需重新审查');}
 csCheck=null;csProposal=null;csMessage='';
 // Retained drafts remain visible and stale, rather than silently discarded.
 fxLog('business correction [fixture]',reason);
 closeModal();render();
}
function g2ChangeAnswer(index){
 if(!g2CanCorrect()||!Number.isInteger(index)||index<0||index>=fc().options.length)return;
 // This action only changes the business choice after an explicit correction.
 if(!fx.g2Corrections?.length||fx.decision||fx.feas||fx.answer===fc().options[index])return;
 fx.answer=fc().options[index];fx.questionOpen=false;
 fxLog('corrected business choice [fixture]',fx.answer);render();
}
const g2Investigations={
 A01:{candidates:[['客户主数据候选','客户级标识 · 销售干预对象'],['合同明细候选','合同级标识 · 财务统计范围']],missing:'客户与合同的真实映射、主数据责任方及有效期尚未调查。'},
 A02:{candidates:[['事件时间窗口候选','实时事件时间、迟到事件处理'],['T+1 结算候选','批次结算与对账口径']],missing:'实际 Flink 窗口、水位线、结算时间与运行记录尚未查询。'},
 A03:{candidates:[['内部客户端口候选','内部范围，不推断外部授权'],['脱敏风险端口候选','外部范围候选，仅风险等级']],missing:'实际授权策略、平台生效及撤销记录尚未核查。'}
};
function g2DecisionMaterial(){
 const source=g2Investigations[fx.id],supported=g2SupportedChoice(fx,fx.id);
 return '<section class="v4section" aria-label="专业调查材料"><div class="v4sectionhead"><strong>专业调查材料</strong>'+tag('案例夹具')+'</div><p class="muted">以下仅是已知案例输入与待验证候选，不是 AI 实际检索结果。</p>'+
 '<div class="fx-diff">'+source.candidates.map(([name,detail])=>'<div><strong>'+esc(name)+'</strong><p>'+esc(detail)+'</p></div>').join('')+'</div>'+
 '<p><strong>待调查证据：</strong>'+esc(source.missing)+'</p><p><strong>当前业务约定：</strong>'+esc(fx.answer||'尚未确认')+'</p>'+
 (supported?'<p class="muted">当前约定与已定义的案例 oracle 匹配；专业判断仍需 BP 确认。</p>':'<div class="notice error">该业务约定暂无独立夹具证据支持；不能记录为已解决或确认承诺。需补充证据，或由业务纠正约定。</div>')+'</section>';
}
const g2PreviousDecide=fxDecide,g2PreviousConfirm=fxConfirm;
fxDecide=function(){
 if(!g2CaseContext()||!g2SupportedChoice(fx,fx.id))return notify('当前约定缺少可核对证据，不能确认专业判断');
 const before=fx.decision;g2PreviousDecide();
 if(!before&&fx.decision){
  fx.g2Investigation={answer:fx.answer,decision:fc().decision,candidateSource:'case fixture',fixture:true};render();
 }
};
fxConfirm=function(){
 if(!g2CaseContext()||!g2SupportedChoice(fx,fx.id))return notify('当前业务约定未取得证据支持');
 return g2PreviousConfirm();
};
function g2ValueCurrent(){
 if(!fx.consumed||!g2ProofCurrent(fx,fx.id))return null;
 const evidence=fx.g2Proof.implementation;
 return (fx.g2ValueFeedback||[]).find(v=>v.implementation===evidence)||null;
}
function g2RecordValue(){
 if(!g2CaseContext()||s.role!=='business'||!fx.consumed||!g2ProofCurrent(fx,fx.id)||g2ValueCurrent())return notify('仅可反馈当前已确认交付结果');
 const result=$('g2ValueResult')?.value,detail=$('g2ValueDetail')?.value.trim()||'';
 if(!['满足','部分满足','未满足'].includes(result)||detail.length>2000)return notify('请选择实际使用价值');
 fx.g2ValueFeedback??=[];
 fx.g2ValueFeedback.push({result,detail,goal:fx.goal,caseId:fx.id,implementation:fx.g2Proof.implementation,fixture:true});
 fxLog('consumer value feedback [fixture]',result);render();
}
function g2ValuePanel(){
 if(!fx.consumed||!g2ProofCurrent(fx,fx.id))return '';
 const v=g2ValueCurrent();
 return '<section class="v4section" aria-label="业务使用价值反馈"><div class="v4sectionhead"><strong>实际使用价值反馈</strong>'+tag('可选 · 模拟')+'</div><p class="muted">关联当前业务目标及已确认交付版本。使用反馈不同于技术验收，不会自动修改契约或批准发布。</p>'+
 (v?'<p><strong>'+esc(v.result)+'</strong> · '+esc(v.detail||'未补充说明')+'</p><small>'+esc(v.goal)+'</small>':
 '<label>是否满足目标 <select id="g2ValueResult" aria-label="是否满足目标"><option value="">请选择</option><option>满足</option><option>部分满足</option><option>未满足</option></select></label><label>补充说明（可选）<textarea id="g2ValueDetail" aria-label="价值反馈说明" rows="2" maxlength="2000"></textarea></label>'+b('记录使用反馈','g2RecordValue()','primary'))+'</section>';
}
const g2PriorBusinessJourney=fxRoleText;
fxRoleText=function(){
 let html=g2PriorBusinessJourney();
 if(s.role==='bp'&&fx.goal&&fx.route&&fx.route!=='reuse'&&fx.answer&&!fx.agreement&&!fx.decision){
  const material=g2DecisionMaterial();
  if(!g2SupportedChoice(fx,fx.id))return material;
  html=material+html;
 }
 if(s.role==='business'&&g2CanCorrect()){
  if(!g2SupportedChoice(fx,fx.id)){
   html=fxSection('当前约定待调查','<p>已记录你的约定 '+esc(fx.answer)+'，暂无可核对的案例证据，不能确认承诺。无需提供技术方案。</p>');
  }
  html+=fxSection('业务纠正',b('纠正业务约定','g2CorrectionForm()')+
    (fx.g2Corrections?.length&&!fx.decision&&!fx.feas?'<p>已保留原约定及纠正记录。如需变更业务选择，可在此更新：</p><div class="actions">'+fc().options.map((o,i)=>b(esc(o),"g2ChangeAnswer("+i+")")).join('')+'</div>':''));
 }
 if(s.role==='business')html+=g2ValuePanel();
 if(s.role==='bp'&&fx.g2Corrections?.length)html+=fxSection('业务纠正记录',fx.g2Corrections.map(c=>'<p>'+esc(c.reason)+' · 原约定 '+esc(c.answer)+'</p>').join(''));
 return html;
};


const g2PriorVerificationRole=fxRoleText;
fxRoleText=function(){
 const html=g2PriorVerificationRole();
 if(s.role!=='acceptance'||!fx.goal)return html;
 const sql=fx.g2Proof?.sql;
 const valid=!!sql&&fx.g2Proof.implementation===g2Implementation(fx,fx.id)&&g2SqlReceiptValid(sql,fx.id,g2AcceptanceCandidate(fx,fx.id),g2Implementation({...fx,round:fx.round-1},fx.id),fx.round);
 const pending=g2AcceptancePending?.id===fx.id&&g2AcceptancePending.binding===g2Implementation(fx,fx.id);
 return html+'<section class="v4section" aria-label="独立 SQL 执行证据"><div class="v4sectionhead"><strong>独立 SQL 执行证据</strong>'+tag('SQLite · 夹具')+'</div><p class="muted">服务端执行固定的错误/修正 SQL 夹具，不执行实际交付 SQL，也不代表跨引擎或生产授权。</p>'+
 (pending?'<p role="status">正在运行独立 SQL 验证…</p>':fx.g2AcceptanceError?'<p role="alert">'+esc(fx.g2AcceptanceError)+'</p>':valid?
 '<p>执行结果：'+(sql.pass?'PASS':'FAIL')+'</p><p>字段集合：'+(sql.columnsMatch?'一致':'不一致')+'；结果行：'+(sql.rowsMatch?'一致':'不一致')+'</p><p>预期 '+sql.expectedRows+' 行 / 实际 '+sql.actualRows+' 行</p><small>'+esc(sql.scope)+'</small>':'<p>当前没有有效执行回执。</p>')+'</section>';
};


function g2WithdrawKnowledge(){
 if(!g2CaseContext()||s.page!=='fusion'||s.role!=='gov'||!g2KnowledgeCurrent(fx,fx.id))return notify('仅治理可撤回当前已审查知识');
 fx.g2WithdrawnKnowledge??=[];
 fx.g2WithdrawnKnowledge.push(structuredClone(fx.g2Knowledge));
 fx.knowledge=false;fx.g2Knowledge=null;
 fxLog('withdraw knowledge [fixture]','撤回当前知识引用；历史记录保留，不代表生产撤权');render();
}
function g2UseKnowledge(){
 if(!g2CaseContext()||s.page!=='fusion'||s.role!=='ops'||!g2KnowledgeCurrent(fx,fx.id))return notify('当前项目知识不可引用或已失效');
 // Reference only. No execution, no new approval and no cross-case copy.
 fxLog('reference reviewed knowledge [fixture]','仅当前版本与适用范围；不执行补救动作');render();
}
function g2RunPanel(){
 const f=g2RunFixtures[fx.id],proof=g2ProofCurrent(fx,fx.id),observed=g2ObservationCurrent(fx,fx.id);
 return '<section class="v4section" aria-label="运行调查与业务影响"><div class="v4sectionhead"><strong>运行调查与业务影响</strong>'+tag('案例夹具')+'</div><p><strong>事件：</strong>'+esc(f.signal)+'</p><p><strong>可能业务影响：</strong>'+esc(f.impact)+'</p>'+
 '<div class="fx-diff"><div><strong>声明关系</strong><p>'+esc(f.declared)+'</p></div><div><strong>观测证据</strong><p>'+esc(observed?f.observed:'当前无有效运行核对回执')+'</p></div></div><p><strong>核对方法：</strong>'+esc(f.check)+'</p><p class="muted">未接真实观测平台，不把声明依赖等同于运行血缘。模拟补救不执行外部动作，也不代表实际授权。</p>'+
 (!proof?'<div class="notice error">当前交付验证证据失效，不能确认恢复。</div>':'')+'</section>';
}
function g2KnowledgePanel(){
 const valid=g2KnowledgeCurrent(fx,fx.id),observed=g2ObservationCurrent(fx,fx.id);
 return '<section class="v4section" aria-label="知识引用与适用范围"><div class="v4sectionhead"><strong>知识引用与适用范围</strong>'+tag('当前项目 · 夹具')+'</div>'+
 (valid?'<p>已审查知识仅关联当前交付版本及观测回执。</p><p><strong>适用范围：</strong>'+esc(fx.g2Knowledge.scope)+'</p><p class="muted">引用仅提供核对依据，不授权执行、跨项目共享或真实生产知识发布。</p>'+
 (s.role==='ops'?b('引用当前处置知识','g2UseKnowledge()'):s.role==='gov'?b('撤回知识引用','g2WithdrawKnowledge()'):''):
 '<p role="status">'+(observed?'暂无可引用的已审查知识；需治理确认。':'运行或交付证据缺失/失效，不可引用知识。')+'</p>')+
 (fx.g2WithdrawnKnowledge?.length?'<small>历史撤回记录 '+fx.g2WithdrawnKnowledge.length+' 项 · 只读保留</small>':'')+'</section>';
}
const g2PriorOperationsRole=fxRoleText;
fxRoleText=function(){
 const html=g2PriorOperationsRole();
 if(!fx.goal||!fx.consumed||!['ops','gov'].includes(s.role))return html;
 return html+(s.role==='ops'?g2RunPanel():'')+g2KnowledgePanel();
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
