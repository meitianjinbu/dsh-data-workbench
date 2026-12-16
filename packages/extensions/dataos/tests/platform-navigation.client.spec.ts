import {describe,expect,it} from 'vitest'
import {platformUrl} from '../src/client/platform-navigation.ts'
describe('explicit platform navigation',()=>{
  it('accepts a user-supplied HTTPS platform link without attaching context',()=>{
    expect(platformUrl(' https://dataworks.example/console?project=demo ')).toBe('https://dataworks.example/console?project=demo')
  })
  it('refuses invalid, unsafe or self-referencing navigation',()=>{
    for(const input of ['','http://example.com','javascript:alert(1)','https://name:pass@example.com','https://','https://dsh.example/current','https://example.com/'+ 'a'.repeat(4096)])
      expect(platformUrl(input,'https://dsh.example')).toBeUndefined()
  })
})
