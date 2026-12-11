import { describe, it, expect } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import * as RequirementDiagnostics from '../../../workbench/requirements/src/plugin.ts'

/** DSH-native tool registration + guarded dispatch, not a full application profile. */
describe('Data Workbench requirements: native DSH tools', () => {
  it('registers, executes, rejects malformed input and unregisters on disposal', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(PersistedSessionDataService)
      await ctx.plugin(SessionProjectionRegistry)
      await ctx.plugin(SystemPrompt)
      await ctx.plugin(ToolRuntime)
      await ctx.plugin(NativeToolRegistry)
      const plugin = ctx.plugin(RequirementDiagnostics)
      await plugin
      const tools = ctx.tools.getAll().map(tool => tool.name)
      expect(tools).toContain('requirement_plan_diagnostics')
      const invoke = async (id: string, planJson: string) => {
        const result = await ctx.tools.execute({
          calls: [{ type: 'tool-call', id: brandString<ToolCallId>(id), name: 'requirement_plan_diagnostics', arguments: JSON.stringify({ planJson }) }],
          signal: new AbortController().signal,
        })
        const output = result.results[0]?.result
        expect(output?.isError).toBe(false)
        if (output?.isError || typeof output?.value !== 'string') throw new Error('Tool result was not the canonical JSON string')
        return JSON.parse(output.value) as { kind: string; errors: string[]; canCommit: boolean }
      }
      const invalid = await invoke('invalid', '{not json')
      expect(invalid).toMatchObject({ kind: 'NON_AUTHORITATIVE_DIAGNOSTIC', errors: ['INVALID_JSON'], canCommit: false })
      const empty = await invoke('empty', JSON.stringify({ components: [], consumptionIds: [], gapIds: [], obligationIds: [] }))
      expect(empty).toMatchObject({ errors: ['EMPTY_PLAN'], canCommit: false })
      await plugin.dispose()
      expect(ctx.tools.getAll().map(tool => tool.name)).not.toContain('requirement_plan_diagnostics')
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

describe('local fixture composition boundary',()=>{
 it('rejects non-headless or missing profile and invalid database path before opening storage',async()=>{
  const {mkdtemp,rm,access}=await import('node:fs/promises')
  const {join}=await import('node:path')
  const {tmpdir}=await import('node:os')
  const dir=await mkdtemp(join(tmpdir(),'workbench-isolation-'))
  try{
   const path=join(dir,'must-not-exist.db')
   for(const profile of [undefined,'web','sdk','acp','sdk-minimal']){
    const ctx=new Context()
    try{
     if(profile)ctx.provide('profileContext',{name:profile} as never)
     await expect(RequirementDiagnostics.apply(ctx,{mode:'LOCAL_FIXTURE',databasePath:path})).rejects.toThrow('INVALID_LOCAL_FIXTURE_COMPOSITION')
     await expect(access(path)).rejects.toMatchObject({code:'ENOENT'})
     expect(ctx.get('workbenchLocal')).toBeUndefined()
    }finally{await ctx.fiber.dispose()}
   }
   const ctx=new Context()
   try{
    ctx.provide('profileContext',{name:'headless'} as never)
    await expect(RequirementDiagnostics.apply(ctx,{mode:'LOCAL_FIXTURE',databasePath:'relative.db'})).rejects.toThrow('INVALID_LOCAL_FIXTURE_COMPOSITION')
   }finally{await ctx.fiber.dispose()}
  }finally{await rm(dir,{recursive:true,force:true})}
 })
 it('unregisters local analysis and closes the gateway when its owning plugin unloads',async()=>{
  const {mkdtemp,rm}=await import('node:fs/promises')
  const {join}=await import('node:path')
  const {tmpdir}=await import('node:os')
  const dir=await mkdtemp(join(tmpdir(),'workbench-dispose-'))
  const ctx=new Context()
  try{
   ctx.provide('profileContext',{name:'headless'} as never)
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   const fiber=ctx.plugin(RequirementDiagnostics,{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db')})
   await fiber
   const local=ctx.workbenchLocal
   expect(local.mode).toBe('LOCAL_FIXTURE')
   const request={projectId:'local-project',demandId:'d',title:'KPI',commandId:'c',idempotencyKey:'k',intake:{message:'Need KPI',sourceRefs:[],attachments:[]}}
   await expect(local.submit(request)).resolves.toMatchObject({demand:{demandId:'d'}})
   await fiber.dispose()
   expect(ctx.get('workbenchLocal')).toBeUndefined()
   expect(ctx.tools.getAll().map(t=>t.name)).not.toContain('requirement_context_analyze')
   await expect(local.submit({...request,demandId:'after',commandId:'after',idempotencyKey:'after'})).rejects.toThrow('SQLite demand store unavailable')
  }finally{await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})}
 })
})
