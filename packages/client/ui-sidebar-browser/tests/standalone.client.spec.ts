// @vitest-environment jsdom
import {afterEach,it,expect} from 'vitest'
import {createStandaloneBrowserService} from '../src/client/standalone.ts'
afterEach(()=>document.body.replaceChildren())
it('opens a native managed page without a Session, with fixed sandbox and disposal',async()=>{
 const service=createStandaloneBrowserService(()=> 'https://dsh.test')
 const host=document.createElement('div');host.id='managed';document.body.append(host)
 for(const url of ['http://platform.test/','https://dsh.test/work','https://user:pass@platform.test/','https://platform.test/?token=secret','https://platform.test/#secret','javascript:alert(1)'])expect(service.open(url)).toBeUndefined()
 const page=service.open('https://platform.test/workspace')!
 expect(page).toBeDefined()
 const detach=page.mount(host.id)
 const frame=host.querySelector('iframe')!
 expect(frame.src).toBe('https://platform.test/workspace')
 expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-forms')
 expect(frame.referrerPolicy).toBe('no-referrer')
 expect(page.getSnapshot()?.target?.url).toBe('https://platform.test/workspace')
 expect('sandbox' in page).toBe(false)
 expect('loadUrl' in page).toBe(false)
 detach();await page.close()
 expect(host.querySelector('iframe')).toBeNull()
 const second=service.open('https://platform.test/another')!
 second.mount(host.id)
 await service.close()
 expect(host.querySelector('iframe')).toBeNull()
 expect(service.open('https://platform.test/')).toBeUndefined()
})
