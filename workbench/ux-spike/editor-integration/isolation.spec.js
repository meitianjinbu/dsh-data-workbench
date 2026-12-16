import {test,expect} from '@playwright/test';
test.beforeEach(async ({context})=>{
 await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='localhost'||url.hostname==='127.0.0.1')return route.continue();
   return route.abort();
 });
});
test('upstream same-realm singleton invalidates the first mounted editor',async({page})=>{
 await page.goto('/dataos-editor-probe.html');
 await page.waitForFunction(()=>!!window.probe);
 const result=await page.evaluate(()=>{
   const p=window.probe;
   const first=p.first;
   const second=p.create('fixture-b','#second');
   return {same:first===p.getInstance(),second:second===p.getInstance(),firstReadsSecond:first.getYaml()===second.getYaml(),firstUnmounted:document.querySelector('#editor').childElementCount===0};
 });
 expect(result).toEqual({same:false,second:true,firstReadsSecond:true,firstUnmounted:true});
});
test('separate frame realms retain distinct synthetic documents and editor modes',async({page},testInfo)=>{
 await page.goto('/dataos-editor-probe.html');
 await page.waitForFunction(()=>!!window.probe);
 await page.evaluate(()=>{window.probe.first.destroy();document.body.replaceChildren();for(const id of ['fixture-a','fixture-b']){const frame=document.createElement('iframe');frame.title=id;frame.src='/dataos-editor-probe.html?id='+id;frame.style.cssText='width:49%;height:95vh;border:1px solid #999';document.body.append(frame)}});
 const a=page.frameLocator('iframe[title="fixture-a"]'),b=page.frameLocator('iframe[title="fixture-b"]');
 await expect(a.locator('#editor')).not.toBeEmpty();
 await expect(b.locator('#editor')).not.toBeEmpty();
 const frames=page.frames().filter(f=>f.url().includes('?id='));
 const af=frames.find(f=>f.url().endsWith('fixture-a')),bf=frames.find(f=>f.url().endsWith('fixture-b'));
 await af.waitForFunction(()=>!!window.probe);await bf.waitForFunction(()=>!!window.probe);
 await af.evaluate(()=>{const p=window.probe;p.first.setYaml(p.make('edited-a'));p.first.setView('diagram')});
 expect(await af.evaluate(()=>window.probe.first.getYaml())).toContain('edited-a');
 expect(await bf.evaluate(()=>window.probe.first.getYaml())).toContain('fixture-b');
 expect(await bf.evaluate(()=>window.probe.first.getView())).toBe('form');
 for(const [width,height] of [[1366,768],[1440,900],[1920,1080]]){
   await page.setViewportSize({width,height});
   await page.screenshot({path:testInfo.outputPath('editor-isolation-'+width+'.png')});
 }
 await af.evaluate(()=>window.probe.first.destroy());
 expect(await bf.evaluate(()=>window.probe.first.getYaml())).toContain('fixture-b');
});
