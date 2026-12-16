import {test,expect} from '@playwright/test';
const url='http://127.0.0.1:4173/recovery/index.html';
const names={A01:'客户续约风险',A02:'实时订单异常监测',A03:'敏感客户数据交付'};
const button=(page,name)=>page.locator('#content').getByRole('button',{name,exact:true}).first();
const click=(page,name)=>button(page,name).click();
const role=(page,r)=>page.locator('#role').selectOption(r);
async function start(page){const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await expect(page.locator('#nav')).toBeVisible();return errors;}
async function openProject(page,id){
 await page.locator('#nav').getByRole('button',{name:'项目',exact:false}).first().click();
 await page.locator('.recovery-case-list .v4task').filter({hasText:names[id]}).getByRole('button').click();
 expect(await page.evaluate(()=>fx.id)).toBe(id);
}
for(const id of Object.keys(names))test(id+' complete historical journey with real graph and no asset mutation',async({page})=>{
 const errors=await start(page);await openProject(page,id);
 await page.locator('#fxGoal').fill('需要业务结果 · '+id);await click(page,'发送 ↑');await click(page,'局部扩展');
 await page.locator('#content .fx-chat .actions button').first().click();
 await role(page,'dev');await click(page,'记录可行性');
 await role(page,'bp');await click(page,'记录专业判断');await click(page,'打开产品与契约');
 const before=await page.evaluate(()=>JSON.stringify(cs()));
 const tabs=await page.locator('#tabs .closetab').count();
 await click(page,'产品 / 端口');
 const graph=page.locator('.dataos-recovery-graph');
 await expect(graph.locator('.react-flow__node')).toHaveCount(3);
 await expect(graph.locator('.react-flow__edge')).toHaveCount(2);
 await graph.locator('.react-flow__node').filter({hasText:'输出端口'}).click();
 await expect(graph.getByRole('button',{name:'查看契约结构'})).toBeVisible();
 await page.screenshot({path:'recovery-'+id+'-graph.png'});
 await graph.getByRole('button',{name:'查看契约结构'}).click();
 await expect(page.locator('#csDescription')).toBeVisible();
 expect(await page.evaluate(()=>JSON.stringify(cs()))).toBe(before);
 expect(await page.locator('#tabs .closetab').count()).toBe(tabs);
 await click(page,'生成字段候选');await click(page,'纳入草稿');await click(page,'验证');await click(page,'运行夹具检查');await expect(page.getByRole('region',{name:'原生校验证据'})).toContainText('业务规则（夹具）PASS');await click(page,'BP 确认候选');
 expect(await page.evaluate(()=>cs().reviewed===cs().revision)).toBe(true);
 await click(page,'返回当前工作');await role(page,'business');await click(page,'确认承诺');
 await role(page,'dev');await click(page,'模拟实现 / 局部修复');await role(page,'acceptance');await click(page,'运行夹具检查');
 await expect.poll(()=>page.evaluate(()=>fx.test)).toBe('FAIL');
 await role(page,'bp');await click(page,'定位受影响组件');
 expect(await page.evaluate(()=>fx.states[fc().bad]==='失效'&&fx.states.base==='通过')).toBe(true);
 await role(page,'dev');await click(page,'模拟实现 / 局部修复');await role(page,'acceptance');await click(page,'运行夹具检查');
 await expect.poll(()=>page.evaluate(()=>fx.test)).toBe('PASS');
 await role(page,'business');await click(page,'确认可用');await role(page,'ops');await click(page,'模拟补救并核对观测');await role(page,'gov');await click(page,'确认适用范围');
 expect(await page.evaluate(()=>fx.knowledge&&fx.observed&&fx.consumed)).toBe(true);
 await page.locator('#nav').getByRole('button',{name:'产品与契约',exact:false}).click();
 await click(page,'生命周期');await click(page,'模拟发布当前版本');
 expect(await page.evaluate(()=>!!cs().publication)).toBe(true);
 await page.evaluate(id=>{recoveryProject('renewal');recoveryProject(id)},id);
 expect(await page.evaluate(()=>fx.knowledge&&!!cs().publication)).toBe(true);
 expect(errors).toEqual([]);
});
test('three viewport layout, dirty draft and scoped graph lifecycle',async({page})=>{
 const errors=await start(page);
 await page.evaluate(()=>{recoveryProject('A01');fx.goal='测试目标';fx.route='extend';fx.answer='客户';fx.decision=true;render();switchRole('bp');csOpen()});
 await page.locator('#csDescription').fill('未保存的独立字段草稿');
 await click(page,'返回当前工作');
 await page.locator('#nav').getByRole('button',{name:'产品与契约',exact:false}).click();
 await expect(page.locator('#csDescription')).toHaveValue('未保存的独立字段草稿');
 await click(page,'产品 / 端口');
 for(const [width,height] of [[1366,768],[1440,900],[1920,1080]]){
  await page.setViewportSize({width,height});
  await expect(page.locator('.dataos-recovery-graph .react-flow__node')).toHaveCount(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'recovery-layout-'+width+'.png'});
 }
 // A mismatched port version remains unlinked and cannot open a contract.
 await page.evaluate(()=>{cs().product.outputPorts[0].version='bad-version';render()});
 await expect(page.locator('.dataos-recovery-graph .react-flow__edge')).toHaveCount(1);
 await page.locator('.dataos-recovery-graph .react-flow__node').filter({hasText:'输出端口'}).click();
 await expect(page.locator('.dataos-recovery-graph').getByRole('button',{name:'查看契约结构'})).toHaveCount(0);
 await click(page,'结构与语义');
 await expect(page.locator('#csDescription')).toHaveValue('未保存的独立字段草稿');
 expect(await page.evaluate(()=>cs().contract.schema[0].properties[1].description)).not.toBe('未保存的独立字段草稿');
 expect(errors).toEqual([]);
});

test('native schema pass cannot authorize wrong semantic candidate; transport failure preserves work',async({page})=>{
 const errors=await start(page);
 await page.evaluate(()=>{recoveryProject('A01');fx.goal='测试目标';fx.route='extend';fx.answer='客户';fx.decision=true;render();switchRole('bp');csOpen()});
 await page.locator('#csDescription').fill('合同粒度');
 await click(page,'保存字段说明');await click(page,'验证');
 await click(page,'运行夹具检查');
 const evidence=page.getByRole('region',{name:'原生校验证据'});
 await expect(evidence).toContainText('ODCS 原生结构PASS');
 await expect(evidence).toContainText('业务规则（夹具）FAIL');
 await click(page,'BP 确认候选');expect(await page.evaluate(()=>cs().reviewed)).toBe(null);
 await page.route('**/spike/recovery-validation',route=>route.fulfill({status:503}));
 await click(page,'运行夹具检查');await expect(evidence).toContainText('校验服务不可用');
 expect(await page.evaluate(()=>cs().contract.schema[0].properties[1].description)).toBe('合同粒度');
 await page.unroute('**/spike/recovery-validation');
 await click(page,'结构与语义');await click(page,'生成字段候选');await click(page,'纳入草稿');await click(page,'验证');await click(page,'运行夹具检查');
 await expect(evidence).toContainText('业务规则（夹具）PASS');await click(page,'BP 确认候选');
 expect(await page.evaluate(()=>cs().reviewed===cs().revision)).toBe(true);
 await page.screenshot({path:'recovery-native-validation.png'});
 expect(errors).toEqual([]);
});

test('late native validation cannot confirm another project or changed candidate',async({page})=>{
 const errors=await start(page);
 await page.evaluate(()=>{recoveryProject('A01');fx.goal='测试目标';fx.route='extend';fx.answer='客户';fx.decision=true;render();switchRole('bp');csOpen()});
 await click(page,'生成字段候选');await click(page,'纳入草稿');await click(page,'验证');
 let release,entered;
 const gate=new Promise(r=>{release=r;});
 const started=new Promise(r=>{entered=r;});
 await page.route('**/spike/recovery-validation',async route=>{
   const response=await route.fetch();entered();await gate;await route.fulfill({response});
 });
 await click(page,'运行夹具检查');await started;
 await page.evaluate(()=>{recoveryProject('A02');fx.goal='另一项目';fx.route='extend';fx.answer='订单';fx.decision=true;render();csOpen()});
 await click(page,'验证');
 const arrived=page.waitForResponse(r=>r.url().endsWith('/spike/recovery-validation'));
 release();await arrived;
 await expect(page.getByRole('region',{name:'原生校验证据'})).not.toContainText('业务规则（夹具）PASS');
 await click(page,'BP 确认候选');expect(await page.evaluate(()=>cs().reviewed)).toBe(null);
 expect(await page.evaluate(()=>fx.id)).toBe('A02');
 await page.unroute('**/spike/recovery-validation');
 await click(page,'结构与语义');await click(page,'生成字段候选');await click(page,'纳入草稿');await click(page,'验证');await click(page,'运行夹具检查');
 await expect(page.getByRole('region',{name:'原生校验证据'})).toContainText('业务规则（夹具）PASS');
 expect(errors).toEqual([]);
});

const g2Viewports=[[1366,768],[1440,900],[1920,1080]];
const g2Roles=['business','bp','dev','acceptance','ops','gov'];
const g2Heads=['我的业务工作','需求与承诺','研发工作','交付验证','运行保障','治理工作'];
async function home(page){await page.locator('#nav').getByRole('button',{name:'我的工作',exact:true}).click()}
for(const [width,height] of g2Viewports){
 test('G2 baseline role homes '+width,async({page})=>{
  await page.setViewportSize({width,height});await page.goto(url+'?g2-baseline=1');
  for(const r of g2Roles.filter(r=>r!=='acceptance')){
   await role(page,r);await page.locator('#nav').getByRole('button',{name:'我的工作',exact:false}).first().click();
   await expect(page.locator('#content h1')).toBeVisible();
   await page.screenshot({path:'recovery-g2-baseline-'+r+'-'+width+'.png'});
  }
 });
 test('G2 role homes and project-independent global navigation '+width,async({page})=>{
  const errors=await start(page);await page.setViewportSize({width,height});
  for(const [i,r] of g2Roles.entries()){
   await role(page,r);await home(page);
   await expect(page.locator('#content h1')).toHaveText(g2Heads[i]);
   const global=page.locator('#nav [data-g2-global]');
   await expect(global.getByRole('button')).toHaveCount(5);
   await expect(global).not.toContainText(/续约分析|实时订单|敏感客户/);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await page.screenshot({path:'recovery-g2-'+r+'-'+width+'.png'});
  }
  expect(errors).toEqual([]);
 });
}
test('G2 acceptance negative paths: wrong role, failed result, case isolation',async({page})=>{
 const errors=await start(page);
 await page.evaluate(()=>{recoveryProject('A01');fx.goal='独立检查';fx.route='extend';fx.answer='客户';fx.decision=true;fx.feas=true;fx.agreement=true;for(const [id] of fc().components)fx.states[id]='通过';fx.fixtureActual=fc().actual;cs();render()});
 await expect(button(page,'运行夹具检查')).toHaveCount(0);
 await page.evaluate(()=>fxTest());expect(await page.evaluate(()=>fx.test)).toBe(null);
 await role(page,'acceptance');await click(page,'运行夹具检查');
 await expect.poll(()=>page.evaluate(()=>fx.test)).toBe('FAIL');
 await expect(button(page,'确认可用')).toHaveCount(0);
 await page.evaluate(()=>fxAccept());expect(await page.evaluate(()=>fx.consumed)).toBe(false);
 await page.screenshot({path:'recovery-g2-acceptance-failed.png'});
 await role(page,'business');await expect(button(page,'确认可用')).toHaveCount(0);
 await page.evaluate(()=>fxAccept());expect(await page.evaluate(()=>fx.consumed)).toBe(false);
 await home(page);await expect(page.locator('#nav [data-g2-global]')).not.toContainText('客户续约风险');
 await page.evaluate(()=>{recoveryProject('A02');recoveryProject('A01')});
 await expect.poll(()=>page.evaluate(()=>fx.test)).toBe('FAIL');
 expect(errors).toEqual([]);
});

async function seedG2Portfolio(page,roleName){
 await page.evaluate(async roleName=>{
  // Same deterministic input for baseline/candidate. Not participant oracle
  // or a claim of actual enterprise assignment.
  recovery.cases={};
  for(const id of ['A01','A02','A03']){
   const c=fusionCases[id],state={...fusionSeed(),id,goal:c.goal,route:'extend',answer:c.options[0],questionOpen:false};
   if(id==='A02'||id==='A03'){
    Object.assign(state,{decision:true,feas:true,agreement:true,states:Object.fromEntries(c.components.map(([k])=>[k,'通过'])),fixtureActual:c.expected});
   }
   if(state.agreement){
    const prior=fx;fx=state;const cdoc=cs();fx=prior;
    cdoc.contract.schema[0].properties[1].description=contractFixtures[id].rule;cdoc.reviewed=cdoc.revision;
    const snapshot=JSON.stringify({caseId:id,revision:cdoc.revision,product:cdoc.product,contract:cdoc.contract});
    cdoc.g2Review={snapshot,fixture:true};
    state.g2Baseline={subject:JSON.stringify({id,route:state.route,goal:state.goal,answer:state.answer,document:snapshot}),fixture:true};
   }
   if(id==='A03'){
    const binding=JSON.stringify({subject:state.g2Baseline.subject,states:state.states,actual:state.fixtureActual,round:state.round});
    const response=await fetch('/spike/recovery-acceptance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({caseId:id,candidate:'correct',binding,attempt:1})});
    if(!response.ok)throw Error('seed SQL fixture unavailable');
    const sql=await response.json();if(!sql.pass)throw Error('seed SQL fixture failed');
    state.round=1;state.test='PASS';state.consumed=roleName!=='business';
    state.g2Proof={result:'PASS',implementation:JSON.stringify({subject:state.g2Baseline.subject,states:state.states,actual:state.fixtureActual,round:state.round}),fixture:true,sql};
   }
   recovery.cases[id]=state;
  }
  Object.assign(s,{submitted:true,baseline:true,test:'pass',approved:true,incident:'resolved',knowledge:'candidate'});
  recovery.project='renewal';recoverySave();save();render();
 },roleName);
}
const g2ExpectedAction={
 business:'确认业务结果',bp:'审查证据与专业判断',dev:'并行可行性调查',
 acceptance:'独立验证交付结果',ops:'运行履约调查',gov:'知识候选审查'
};
for(const [width,height] of g2Viewports){
 test('G2 populated role journey screenshots '+width,async({page})=>{
  await page.setViewportSize({width,height});
  for(const mode of ['baseline','candidate']){
   await page.goto(url+(mode==='baseline'?'?g2-baseline=1':''));
   for(const r of g2Roles.filter(r=>mode!=='baseline'||r!=='acceptance')){
    await seedG2Portfolio(page,r);await role(page,r);
    await page.locator('#nav').getByRole('button',{name:'我的工作',exact:false}).first().click();
    if(mode==='candidate'){
     const queue=page.getByRole('region',{name:'待我处理',exact:true});
     await expect(queue.getByText(g2ExpectedAction[r],{exact:true})).toBeVisible();
     const decision=queue.locator('[data-g2-decision]').filter({hasText:g2ExpectedAction[r]});
     if(await decision.count()){await expect(decision.getByText('为什么需要我',{exact:true})).toBeVisible();await expect(decision.getByText('当前依据',{exact:true})).toBeVisible();}
     await expect(page.locator('[data-g2-home] .recovery-case-list')).toHaveCount(0);
     if(r==='dev'||r==='ops'){
      const tools=page.getByRole('region',{name:'专业工具',exact:true});
      await expect(tools.getByRole('button')).toHaveCount(2);
      await expect(tools).not.toContainText(r==='dev'?'作业运维':'SQL / JAR 开发');
     }
     expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
    await page.screenshot({path:'recovery-g2-loaded-'+mode+'-'+r+'-'+width+'.png'});
   }
  }
 });
}
test('G2 role work projection keeps projects separate and restores the selected work',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'bp');await role(page,'bp');await home(page);
 const first=page.locator('[data-g2-work="A01:bp"]');
 await expect(first).toContainText('审查证据与专业判断');
 await first.getByRole('button',{name:'继续处理 →'}).click();
 expect(await page.evaluate(()=>[recovery.project,fx.id,s.role])).toEqual(['A01','A01','bp']);
 await click(page,'记录专业判断');await home(page);
 await expect(first).not.toContainText('审查证据与专业判断');
 await role(page,'acceptance');await home(page);
 const second=page.locator('[data-g2-work="A02:acceptance"]');
 await second.getByRole('button',{name:'继续处理 →'}).click();
 expect(await page.evaluate(()=>[recovery.project,fx.id,s.role])).toEqual(['A02','A02','acceptance']);
 await click(page,'运行夹具检查');
 await expect.poll(()=>page.evaluate(()=>fx.test)).toBe('PASS');
 await home(page);await expect(second).toContainText('已验证');
 await page.evaluate(()=>{recoveryProject('A01')});
 expect(await page.evaluate(()=>[fx.id,fx.decision,fx.test])).toEqual(['A01',true,null]);
 expect(errors).toEqual([]);
});

test('G2 AI collaboration is project and role scoped; unsent input restores without fabricated tool receipts',async({page})=>{
 const errors=await start(page);await openProject(page,'A01');
 await page.evaluate(()=>{s.rail=false;render()});
 await page.locator('#crumb').getByRole('button',{name:'AI 协作',exact:true}).click();
 const input=page.getByRole('textbox',{name:'当前项目 AI 指令'});
 await input.fill('仅 A01 的未发送指令');
 await page.evaluate(()=>recoveryProject('A02'));
 await expect(input).toHaveValue('');
 await input.fill('仅 A02 的协作指令');
 await page.locator('#rail').getByRole('button',{name:'发送',exact:true}).click();
 await expect(page.locator('#rail .railmsgs')).toContainText('仅 A02 的协作指令');
 await expect(page.locator('#rail .railmsgs')).not.toContainText('调查样例');
 await expect(page.locator('#rail .railmsgs')).toContainText('尚未执行');
 await page.evaluate(()=>recoveryProject('A01'));
 await expect(input).toHaveValue('仅 A01 的未发送指令');
 await expect(page.locator('#rail .railmsgs')).not.toContainText('仅 A02');
 await role(page,'bp');
 await expect(input).toHaveValue('');
 await role(page,'business');
 await expect(input).toHaveValue('仅 A01 的未发送指令');
 await input.fill('');
 await page.evaluate(()=>{recoveryProject('A02');recoveryProject('A01')});
 await expect(input).toHaveValue('');
 await page.screenshot({path:'recovery-g2-scoped-ai.png'});
 expect(errors).toEqual([]);
});
test('G2 professional tool roles, deferred AI focus and preserved native draft',async({page})=>{
 const errors=await start(page);await role(page,'dev');await home(page);
 const tools=page.getByRole('region',{name:'专业工具',exact:true});
 await tools.getByRole('button',{name:'DataWorks · 开发',exact:true}).click();
 expect(await page.evaluate(()=>browserTab().tool)).toBe('dwdev');
 await page.evaluate(()=>{s.baseline=true;s.focusPolicy='active';render()});
 const original=await page.evaluate(()=>s.activeBrowser);
 await page.locator('#nativeSql').fill('SELECT 123 AS unsaved_fixture;');
 await page.evaluate(()=>requestFocus('flinkdev',null,'核查另一个作业',s.version));
 expect(await page.evaluate(()=>s.activeBrowser)).toBe(original);
 expect(await page.evaluate(()=>browserTab().draft)).toBe('SELECT 123 AS unsaved_fixture;');
 await page.evaluate(()=>acceptFocus());
 expect(await page.evaluate(()=>browserTab().tool)).toBe('flinkdev');
 expect(await page.evaluate(id=>s.browserTabs.find(t=>t.id===id).draft,original)).toBe('SELECT 123 AS unsaved_fixture;');
 await page.evaluate(()=>openBrowserMenu());
 const menu=page.getByRole('dialog');
 await expect(menu.getByRole('button',{name:'DataWorks · DataStudio',exact:true})).toBeVisible();
 await expect(menu).not.toContainText('运维中心');
 await page.evaluate(()=>{closeModal();requestFocus('dwops',null,'错误角色目标',s.version)});
 expect(await page.evaluate(()=>s.focusRequest)).toBe(null);
 await page.evaluate(()=>{recoveryProject('A02');requestFocus('flinkdev',null,'错误项目目标',s.version)});
 expect(await page.evaluate(()=>s.focusRequest)).toBe(null);
 await home(page);
 await page.getByRole('region',{name:'恢复专业工作'}).getByRole('button',{name:'恢复',exact:true}).first().click();
 expect(await page.evaluate(()=>[recovery.project,browserTab().tool,browserTab().draft])).toEqual(['renewal','dwdev','SELECT 123 AS unsaved_fixture;']);
 await page.screenshot({path:'recovery-g2-professional-dirty.png'});
 await role(page,'ops');await home(page);
 await page.getByRole('region',{name:'专业工具'}).getByRole('button',{name:'Flink · 作业运维',exact:true}).click();
 expect(await page.evaluate(()=>browserTab().tool)).toBe('flinkops');
 await page.evaluate(()=>openBrowserMenu());
 await expect(page.getByRole('dialog')).not.toContainText('SQL / JAR 开发');
 await page.evaluate(()=>closeModal());
 await page.screenshot({path:'recovery-g2-professional-ops.png'});
 expect(errors).toEqual([]);
});

test('G2 exact-version evidence blocks stale consumption, observation and publication',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'business');await role(page,'business');
 await page.evaluate(()=>recoveryProject('A03'));
 await expect(button(page,'确认可用')).toBeVisible();
 await page.evaluate(()=>{cs().contract.schema[0].properties[1].description='changed without review';render()});
 await expect(button(page,'确认可用')).toHaveCount(0);
 await expect(page.locator('#content')).toContainText('交付证据已失效');
 await page.evaluate(()=>fxAccept());expect(await page.evaluate(()=>fx.consumed)).toBe(false);
 await role(page,'acceptance');
 await click(page,'运行夹具检查');expect(await page.evaluate(()=>fx.test)).toBe(null);
 await role(page,'ops');await page.evaluate(()=>fxObserve());expect(await page.evaluate(()=>fx.observed)).toBe(false);
 await role(page,'gov');await page.evaluate(()=>{csOpen();csTab('life');csPublish()});
 await expect(page.getByRole('region',{name:'版本关联证据'})).toContainText('缺少或已失效');
 expect(await page.evaluate(()=>cs().publication)).toBe(null);
 await page.screenshot({path:'recovery-g2-stale-evidence.png'});
 expect(errors).toEqual([]);
});
test('G2 unsaved contract draft cannot validate or approve; real graph remains read-only',async({page})=>{
 const errors=await start(page);
 await page.evaluate(()=>{recoveryProject('A01');fx.goal='测试目标';fx.route='extend';fx.answer='客户';fx.decision=true;render();switchRole('bp');csOpen()});
 await click(page,'生成字段候选');await click(page,'纳入草稿');await click(page,'验证');await click(page,'运行夹具检查');
 await expect(page.getByRole('region',{name:'原生校验证据'})).toContainText('业务规则（夹具）PASS');
 await click(page,'结构与语义');await page.locator('#csDescription').fill('未保存的口径修改');
 await click(page,'验证');await click(page,'运行夹具检查');await click(page,'BP 确认候选');
 expect(await page.evaluate(()=>cs().reviewed)).toBe(null);
 await click(page,'结构与语义');await expect(page.locator('#csDescription')).toHaveValue('未保存的口径修改');
 await click(page,'放弃');await click(page,'验证');await click(page,'运行夹具检查');await expect(page.getByRole('region',{name:'原生校验证据'})).toContainText('业务规则（夹具）PASS');
 await click(page,'BP 确认候选');expect(await page.evaluate(()=>cs().g2Review.snapshot)).toBeTruthy();
 await click(page,'生命周期');await expect(page.getByRole('region',{name:'版本关联证据'})).toContainText('当前候选已审查');
 await page.screenshot({path:'recovery-g2-version-evidence.png'});
 expect(errors).toEqual([]);
});

test('G2 successor preserves published fixture and requires fresh validation and business approval',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'business');await role(page,'business');await page.evaluate(()=>recoveryProject('A03'));
 await click(page,'确认可用');await role(page,'ops');await click(page,'模拟补救并核对观测');await role(page,'gov');await click(page,'确认适用范围');
 await page.evaluate(()=>{csOpen();csTab('life')});await click(page,'模拟发布当前版本');
 expect(await page.evaluate(()=>cs().publication.version)).toBe('1.0.0');
 const prior=await page.evaluate(()=>JSON.stringify(cs()));
 await role(page,'bp');await page.evaluate(()=>{csOpen();csTab('life')});
 await click(page,'创建后继候选 1.0.1');
 expect(await page.evaluate(()=>[cs().contract.version,cs().product.version,cs().product.outputPorts[0].version,cs().publication,fx.agreement,fx.test,fx.consumed,fx.observed,fx.knowledge])).toEqual(['1.0.1','1.0.1','1.0.1',null,false,null,false,false,false]);
 expect(await page.evaluate(()=>JSON.stringify(fx.g2Releases[0].document))).toBe(prior);
 const history=page.getByRole('region',{name:'契约版本历史'});
 await expect(history).toContainText('1.0.0');await expect(history).toContainText('1.0.1');
 await page.screenshot({path:'recovery-g2-contract-successor.png'});
 await role(page,'business');await page.evaluate(()=>{go('fusion');fxConfirm()});
 expect(await page.evaluate(()=>fx.agreement)).toBe(false);
 await role(page,'bp');await page.evaluate(()=>{csOpen();csTab('check')});
 await click(page,'运行夹具检查');await expect(page.getByRole('region',{name:'原生校验证据'})).toContainText('业务规则（夹具）PASS');
 await click(page,'BP 确认候选');await click(page,'返回当前工作');await role(page,'business');await page.evaluate(()=>go('fusion'));await click(page,'确认承诺');
 expect(await page.evaluate(()=>[fx.agreement,fx.test,cs().publication,JSON.stringify(fx.g2Releases[0].document)])).toEqual([true,null,null,prior]);
 await page.evaluate(()=>{recoveryProject('A01');recoveryProject('A03')});
 expect(await page.evaluate(()=>[cs().contract.version,fx.g2Releases.length,JSON.stringify(fx.g2Releases[0].document)])).toEqual(['1.0.1',1,prior]);
 expect(errors).toEqual([]);
});
test('G2 graph refuses stale exact content and has keyboard-accessible relation list',async({page})=>{
 const errors=await start(page);
 await page.evaluate(()=>{recoveryProject('A01');fx.goal='测试目标';fx.route='extend';fx.answer='客户';fx.decision=true;render();switchRole('bp');csOpen();csTab('product')});
 const graph=page.locator('.dataos-recovery-graph');await expect(graph.locator('.react-flow__node')).toHaveCount(3);
 await graph.locator('.rg-list summary').click();
 const list=graph.locator('.rg-list-items');
 await list.getByRole('button',{name:/精确引用/}).focus();await page.keyboard.press('Enter');
 await expect(graph.getByRole('button',{name:'查看契约结构'})).toBeVisible();
 const before=await page.evaluate(()=>JSON.stringify(cs()));
 await page.screenshot({path:'recovery-g2-graph-keyboard.png'});
 await graph.getByRole('button',{name:'查看契约结构'}).click();
 expect(await page.evaluate(()=>JSON.stringify(cs()))).toBe(before);
 await click(page,'产品 / 端口');
 expect(await page.evaluate(()=>{const snapshot=window.dataosRecoveryGraph.read();cs().contract.schema[0].properties[1].description='changed same revision';return window.dataosRecoveryGraph.openContract(snapshot,0)})).toBe(false);
 expect(await page.evaluate(()=>csView)).toBe('product');
 await page.evaluate(()=>{cs().product.outputPorts[0].version='bad-version';render()});
 await expect(graph.locator('.react-flow__edge')).toHaveCount(1);
 await graph.locator('.rg-list summary').click();await graph.locator('.rg-list-items').getByRole('button',{name:/未解析/}).click();
 await expect(graph.getByRole('button',{name:'查看契约结构'})).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('G2 business rejects an unapproved promise, keeps candidate and requires fresh professional review',async({page})=>{
 const errors=await start(page);await openProject(page,'A01');
 await page.locator('#fxGoal').fill('客户级经营目标');await click(page,'发送 ↑');await click(page,'局部扩展');
 await page.locator('#content .fx-chat .actions button').first().click();
 await role(page,'dev');await click(page,'记录可行性');
 await role(page,'bp');await expect(page.getByRole('region',{name:'专业调查材料'})).toContainText('客户主数据候选');
 await click(page,'记录专业判断');await click(page,'打开产品与契约');await click(page,'生成字段候选');await click(page,'纳入草稿');await click(page,'验证');await click(page,'运行夹具检查');
 await expect(page.getByRole('region',{name:'原生校验证据'})).toContainText('业务规则（夹具）PASS');
 await click(page,'BP 确认候选');const document=await page.evaluate(()=>JSON.stringify(cs().contract));
 await click(page,'返回当前工作');await role(page,'business');
 await click(page,'纠正业务约定');await page.getByRole('textbox',{name:'纠正原因'}).fill('当前承诺遗漏目标适用范围');
 await page.getByRole('dialog').getByRole('button',{name:'提交纠正',exact:true}).click();
 expect(await page.evaluate(()=>[fx.agreement,fx.decision,fx.feas,cs().reviewed,JSON.stringify(cs().contract)])).toEqual([false,false,false,null,document]);
 await expect(button(page,'确认承诺')).toHaveCount(0);
 await page.evaluate(()=>fxConfirm());expect(await page.evaluate(()=>fx.agreement)).toBe(false);
 await page.screenshot({path:'recovery-g2-business-correction.png'});
 await role(page,'bp');await expect(page.locator('#content')).toContainText('当前承诺遗漏目标适用范围');
 await page.evaluate(()=>{recoveryProject('A02');recoveryProject('A01')});
 expect(await page.evaluate(()=>[fx.g2Corrections.length,JSON.stringify(cs().contract)])).toEqual([1,document]);
 expect(errors).toEqual([]);
});
test('G2 unsupported business choice cannot be falsely approved and remains correctable',async({page})=>{
 const errors=await start(page);await openProject(page,'A03');
 await page.locator('#fxGoal').fill('合作方客户风险');await click(page,'发送 ↑');await click(page,'局部扩展');
 await page.locator('#content .fx-chat .actions button').nth(1).click();
 await role(page,'bp');
 await expect(page.getByRole('region',{name:'专业调查材料'})).toContainText('暂无独立夹具证据支持');
 await expect(button(page,'记录专业判断')).toHaveCount(0);
 await page.evaluate(()=>fxDecide());expect(await page.evaluate(()=>fx.decision)).toBe(false);
 await role(page,'business');await click(page,'纠正业务约定');
 await page.getByRole('textbox',{name:'纠正原因'}).fill('合作方不需要联系方式');
 await page.getByRole('dialog').getByRole('button',{name:'提交纠正',exact:true}).click();
 await click(page,'不需要，仅风险等级');
 await role(page,'bp');await click(page,'记录专业判断');
 expect(await page.evaluate(()=>[fx.decision,fx.g2Investigation.answer,fx.agreement])).toEqual([true,'不需要，仅风险等级',false]);
 expect(errors).toEqual([]);
});
test('G2 optional business value feedback stays bound to current consumed result',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'business');await role(page,'business');await page.evaluate(()=>recoveryProject('A03'));
 await expect(page.getByRole('region',{name:'业务使用价值反馈'})).toHaveCount(0);
 await click(page,'确认可用');
 await page.getByLabel('是否满足目标').selectOption('部分满足');await page.getByLabel('价值反馈说明').fill('仍需核对实际使用频率');
 await click(page,'记录使用反馈');
 expect(await page.evaluate(()=>[fx.g2ValueFeedback[0].result,fx.g2ValueFeedback[0].implementation===fx.g2Proof.implementation,fx.observed,fx.knowledge])).toEqual(['部分满足',true,false,false]);
 await expect(page.getByRole('region',{name:'业务使用价值反馈'})).toContainText('仍需核对实际使用频率');
 await page.evaluate(()=>{recoveryProject('A01');recoveryProject('A03')});
 await expect(page.getByRole('region',{name:'业务使用价值反馈'})).toContainText('部分满足');
 await page.screenshot({path:'recovery-g2-business-value.png'});
 await page.evaluate(()=>{cs().contract.schema[0].properties[1].description='changed after consumption';render()});
 await expect(page.getByRole('region',{name:'业务使用价值反馈'})).toHaveCount(0);
 expect(await page.evaluate(()=>fx.g2ValueFeedback.length)).toBe(1);
 expect(errors).toEqual([]);
});

test('G2 independent SQL execution failure and mismatched response block consumption, retry succeeds',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'business');await role(page,'acceptance');await page.evaluate(()=>recoveryProject('A02'));
 const evidence=page.getByRole('region',{name:'独立 SQL 执行证据'});
 await page.route('**/spike/recovery-acceptance',route=>route.fulfill({status:503}));
 await click(page,'运行夹具检查');await expect(evidence).toContainText('独立 SQL 验证不可用');
 await role(page,'business');await page.evaluate(()=>fxAccept());expect(await page.evaluate(()=>fx.consumed)).toBe(false);
 await role(page,'acceptance');await page.unroute('**/spike/recovery-acceptance');
 await page.route('**/spike/recovery-acceptance',async route=>{
  const response=await route.fetch(),body=await response.json();await route.fulfill({response,json:{...body,caseId:'A01'}});
 });
 await click(page,'运行夹具检查');await expect(evidence).toContainText('回执不匹配');expect(await page.evaluate(()=>fx.test)).toBe(null);
 await page.unroute('**/spike/recovery-acceptance');await click(page,'运行夹具检查');
 await expect(evidence).toContainText('执行结果：PASS');await expect.poll(()=>page.evaluate(()=>fx.test)).toBe('PASS');
 await page.screenshot({path:'recovery-g2-sql-acceptance.png'});
 await role(page,'business');await click(page,'确认可用');expect(await page.evaluate(()=>fx.consumed)).toBe(true);
 expect(errors).toEqual([]);
});
test('G2 late SQL receipt cannot cross project or changed implementation',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'business');await role(page,'acceptance');await page.evaluate(()=>recoveryProject('A02'));
 let release,entered;const gate=new Promise(r=>{release=r}),started=new Promise(r=>{entered=r});
 await page.route('**/spike/recovery-acceptance',async route=>{const response=await route.fetch();entered();await gate;await route.fulfill({response});});
 await click(page,'运行夹具检查');await started;
 await page.evaluate(()=>{recoveryProject('A01')});
 const arrived=page.waitForResponse(r=>r.url().endsWith('/spike/recovery-acceptance'));release();await arrived;
 expect(await page.evaluate(()=>[fx.id,fx.test,fx.g2Proof??null])).toEqual(['A01',null,null]);
 await page.evaluate(()=>recoveryProject('A02'));
 const evidence=page.getByRole('region',{name:'独立 SQL 执行证据'});
 await expect(evidence).toContainText('当前没有有效执行回执。');
 expect(await page.evaluate(()=>[fx.test,fx.g2Proof??null])).toEqual([null,null]);
 await page.unroute('**/spike/recovery-acceptance');await click(page,'运行夹具检查');await expect.poll(()=>page.evaluate(()=>fx.test)).toBe('PASS');
 expect(errors).toEqual([]);
});

test('G2 scoped operational evidence and reviewed knowledge withdraw without cross-case reuse',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'business');await role(page,'business');await page.evaluate(()=>recoveryProject('A03'));
 await click(page,'确认可用');await role(page,'ops');
 const run=page.getByRole('region',{name:'运行调查与业务影响'}),knowledge=page.getByRole('region',{name:'知识引用与适用范围'});
 await expect(run).toContainText('当前无有效运行核对回执');
 await expect(knowledge.getByRole('button',{name:'引用当前处置知识'})).toHaveCount(0);
 await click(page,'模拟补救并核对观测');
 await expect(run).toContainText('固定样例：合作方联系方式访问被拒绝');
 await role(page,'gov');await click(page,'确认适用范围');
 await expect(knowledge).toContainText('禁止跨项目传播');
 await role(page,'ops');await click(page,'引用当前处置知识');
 await expect(knowledge).toContainText('当前交付版本');
 expect(await page.evaluate(()=>fx.history.filter(h=>h.command==='reference reviewed knowledge [fixture]').length)).toBe(1);
 await page.evaluate(()=>recoveryProject('A02'));await page.evaluate(()=>g2UseKnowledge());
 expect(await page.evaluate(()=>fx.history.some(h=>h.command==='reference reviewed knowledge [fixture]'))).toBe(false);
 await page.evaluate(()=>recoveryProject('A03'));await role(page,'gov');
 await click(page,'撤回知识引用');
 expect(await page.evaluate(()=>[fx.knowledge,fx.g2Knowledge,fx.g2WithdrawnKnowledge.length,fx.observed])).toEqual([false,null,1,true]);
 await page.evaluate(()=>{csOpen();csTab('life');csPublish()});expect(await page.evaluate(()=>cs().publication)).toBe(null);
 await click(page,'返回当前工作');await role(page,'ops');
 await expect(knowledge.getByRole('button',{name:'引用当前处置知识'})).toHaveCount(0);
 await page.screenshot({path:'recovery-g2-knowledge-withdrawn.png'});
 expect(errors).toEqual([]);
});

test('G2 role home decision cards expose scoped reasons and never turn evidence into an approval',async({page})=>{
 const errors=await start(page);await seedG2Portfolio(page,'business');await role(page,'business');await home(page);
 const queue=page.getByRole('region',{name:'待我处理',exact:true}),card=queue.locator('[data-g2-work="A03:business"]');
 await expect(card).toContainText('确认业务结果');await expect(card).toContainText('当前版本独立夹具验证通过');
 await expect(card).not.toContainText('SQL / JAR');await expect(card.getByRole('button')).toHaveCount(1);
 await card.getByRole('button',{name:'继续处理 →'}).click();expect(await page.evaluate(()=>[fx.id,fx.consumed])).toEqual(['A03',false]);
 await role(page,'bp');await home(page);
 const bp=queue.locator('[data-g2-work="A01:bp"]');
 await expect(bp).toContainText('业务约定');await expect(bp).not.toContainText('合作方');
 await bp.getByRole('button',{name:'继续处理 →'}).click();expect(await page.evaluate(()=>[fx.id,fx.decision])).toEqual(['A01',false]);
 expect(errors).toEqual([]);
});
