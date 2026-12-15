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
 await role(page,'dev');await click(page,'模拟实现 / 局部修复');await role(page,'business');await click(page,'运行夹具检查');
 expect(await page.evaluate(()=>fx.test)).toBe('FAIL');
 await role(page,'bp');await click(page,'定位受影响组件');
 expect(await page.evaluate(()=>fx.states[fc().bad]==='失效'&&fx.states.base==='通过')).toBe(true);
 await role(page,'dev');await click(page,'模拟实现 / 局部修复');await role(page,'business');await click(page,'运行夹具检查');
 expect(await page.evaluate(()=>fx.test)).toBe('PASS');
 await click(page,'确认可用');await role(page,'ops');await click(page,'模拟补救并核对观测');await role(page,'gov');await click(page,'确认适用范围');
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
