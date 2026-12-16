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
const g2OldHome=views.home;
function g2Task(state,id,role){
 const c=fusionCases[id];
 if(!state?.goal)return role==='business'?['表达业务目标','待处理']:['等待业务目标','等待'];
 const ready=state.route==='reuse'||(state.agreement&&c.components.every(([k])=>state.states[k]==='通过'));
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
views.home=function(){
 if(recovery.project==='renewal'&&s.role!=='acceptance'){
  const doc=new DOMParser().parseFromString(g2OldHome(),'text/html');
  const h=doc.querySelector('h1');if(h)h.textContent=g2Headings[s.role];
  return doc.body.innerHTML;
 }
 const id=recovery.project;
 const rows=id==='renewal'?'<div class="v4task"><div class="taskbody"><strong>独立交付验证</strong><small>历史续约工作 · 独立验收未接入</small></div>'+b('查看证据边界',"go('g2Acceptance')")+'</div>':
 Object.entries(fusionCases).map(([caseId,c])=>{
  const current=caseId===fx.id?fx:recovery.cases[caseId];
  const [label,status]=g2Task(current,caseId,s.role);
  return '<div class="v4task"><div class="taskbody"><strong>'+esc(label)+'</strong><small>'+esc(c.name)+'</small></div>'+tag(status,status==='待处理'?'blue':'wait')+b('查看 →',"recoveryProject('"+caseId+"')",status==='待处理'?'primary':'')+'</div>';
 }).join('');
 return '<div class="v4home"><div class="v4heading"><h1>'+g2Headings[s.role]+'</h1>'+tag('模拟角色')+'</div><p class="muted">'+g2Labels[s.role]+'</p>'+
 '<section class="v4section"><div class="v4sectionhead"><strong>工作清单</strong></div>'+rows+'</section></div>'+
 '<section class="v4section recovery-case"><div class="v4sectionhead"><strong>项目空间</strong></div>'+recoveryProjectList()+'</section>';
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
const g2OldRender=render;
render=function(){g2OldRender();if(s.page==='g2Acceptance')$('rail').classList.add('hidden')};
render();
}
