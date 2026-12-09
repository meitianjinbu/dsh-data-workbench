/** Real shipped headless-profile Loader probe for the Workbench diagnostics plugin. */
import type {} from '@deepseek-ai/dsh-tools'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import { bootProductionProfile } from '../../../../../packages/test-support/loader-smoke/tests/fixtures/production-profile.ts'

const [basePatch, subjectPatch] = process.argv.slice(2)
if (basePatch === undefined || subjectPatch === undefined) {
  throw new Error('Expected <base-patch> <subject-patch>')
}
const ctx = await bootProductionProfile({
  binName: 'workbench-requirements-profile-probe',
  profile: 'headless',
  overlayPaths: [basePatch, subjectPatch],
})
try {
  const entry = [...ctx.loader.entries()].find(candidate => candidate.options.id === 'workbench-requirement-diagnostics')
  if (entry?.fiber === undefined) throw new Error('Workbench Loader entry is missing')
  await entry.fiber.await()
  if (!ctx.tools.getAll().some(tool => tool.name === 'requirement_plan_diagnostics')) {
    throw new Error('Workbench tool was not registered on the shipped profile')
  }
  const response = await ctx.tools.execute({
    calls: [{
      type: 'tool-call',
      id: brandString<ToolCallId>('workbench-profile-smoke'),
      name: 'requirement_plan_diagnostics',
      arguments: JSON.stringify({
        planJson: JSON.stringify({ components: [], consumptionIds: [], gapIds: [], obligationIds: [] }),
      }),
    }],
    signal: new AbortController().signal,
  })
  const result = response.results[0]?.result
  if (result?.isError || typeof result?.value !== 'string') {
    throw new Error('Workbench diagnostic tool dispatch failed')
  }
  const output = JSON.parse(result.value) as { kind: string; errors: string[]; canCommit: boolean }
  if (output.kind !== 'NON_AUTHORITATIVE_DIAGNOSTIC'
    || !output.errors.includes('EMPTY_PLAN') || output.canCommit !== false) {
    throw new Error('Workbench diagnostic returned an unsafe or incorrect result')
  }
  process.stdout.write('WORKBENCH_PROFILE_PROBE ' + JSON.stringify({
    loaderActive: true, toolRegistered: true, output, canCommit: false,
  }) + '\n')
} finally {
  await ctx.fiber.dispose()
}
