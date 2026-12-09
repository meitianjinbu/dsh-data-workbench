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
