/** Real shipped headless-profile Loader probe for the Workbench diagnostics plugin. */
import type {} from '@deepseek-ai/dsh-tools'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import { bootProductionProfile } from '../../../../../packages/test-support/loader-smoke/tests/fixtures/production-profile.ts'

const [basePatch, subjectPatch, phase] = process.argv.slice(2)
if (basePatch === undefined || subjectPatch === undefined) {
  throw new Error('Expected <base-patch> <subject-patch>')
}
const ctx = await bootProductionProfile({
  binName: 'workbench-requirements-profile-probe',
  profile: 'headless',
  overlayPaths: [basePatch, subjectPatch],
})
try {
  if(phase){
    // Fail on the missing registered capability, rather than a missing module.
    const tools=ctx.tools.getAll().map(t=>t.name)
    if(!tools.includes('requirement_context_analyze'))throw new Error('Local persisted analysis tool not mounted')
    const local=(ctx as unknown as {workbenchLocal?:{
      submit(request:unknown):Promise<unknown>
      mode:string
    }}).workbenchLocal
    if(!local||local.mode!=='LOCAL_FIXTURE')throw new Error('Trusted local fixture service not mounted')
    if(phase==='submit')await local.submit({demandId:'local-demand',title:'续约率',commandId:'local-command',idempotencyKey:'local-key',intake:{message:'按月分析续约率，供 BI 使用',sourceRefs:[],attachments:[]}})
    const response=await ctx.tools.execute({
     calls:[{type:'tool-call',id:brandString<ToolCallId>('local-'+phase),name:'requirement_context_analyze',arguments:JSON.stringify({demandId:'local-demand'})}],
     signal:new AbortController().signal
    })
    const result=response.results[0]?.result
    if(result?.isError||typeof result?.value!=='string')throw new Error('Local analysis failed')
    const output=JSON.parse(result.value)
    process.stdout.write('WORKBENCH_LOCAL_PROBE '+JSON.stringify({phase,fixture:true,authorized:output.authorized,message:output.intake.message,demandId:output.demandId,evidence:output.evidence,readiness:output.readiness})+'\n')
  }else{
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
  }
} finally {
  await ctx.fiber.dispose()
}
