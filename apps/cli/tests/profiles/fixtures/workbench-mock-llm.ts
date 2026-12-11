import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import {
  type ToolCallId,
  LlmAdapter,
  type ReasoningEffortId,
  type GenerateOptions,
  type LlmResolvedModelInfo,
  type StreamChunk,
} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-tools'

const HIGH = brandString<ReasoningEffortId>('high')
const OFF = brandString<ReasoningEffortId>('off')
/** Workbench-only deterministic transport fixture; not a model quality evaluation. */
class WorkbenchMockAdapter extends LlmAdapter {
  private bpRevision = 0
  override async resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return {
      provider,
      id: model,
      name: model,
      reasoning: {
        efforts: [
          { id: OFF, name: 'Off' },
          { id: HIGH, name: 'High' },
        ],
        defaultEffort: HIGH,
      },
    }
  }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    if (process.env.DSH_CLI_MOCK_FAILURE === '1') {
      yield { type: 'finish', reason: { kind: 'error', failure: { code: 'SERVER', message: 'CLI mock provider failed' } } }
      return
    }
    const last = options.messages.at(-1)
    const toolResult = last?.role === 'tool' ? last : undefined
    if(process.env.WORKBENCH_BP_AGENT==='1'){
      const result=toolResult?.content.filter(b=>b.type==='text').map(b=>b.text).join('')
      const value=result?JSON.parse(result):null
      let name:string|undefined
      let args:object={}
      const demandId='local-demand'
      if(!value){name='demand_load_state';args={demandId}}
      else if(value.demand&&value.issues?.some((issue:{status:string})=>issue.status==='INVESTIGATING')){
        const answer=value.collaboration.find((q:{status:string})=>q.status==='ANSWERED')?.response?.answer
        if(typeof answer!=='string'||!answer)throw Error('Missing authoritative business answer')
        name='agreement_save_draft'
        args={demandId,requestJson:JSON.stringify({commandId:'draft-after-answer',idempotencyKey:'draft-after-answer',expectedRevision:value.demand.revision,intentRevision:value.intent.revision,intentHash:value.intent.contentHash,components:[{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{month:'required',scope:answer}}]})}
      }
      else if(value.demand){
        name='intent_save_draft'
        this.bpRevision=value.demand.revision
        args={demandId,requestJson:JSON.stringify({commandId:'intent',idempotencyKey:'intent',expectedRevision:value.demand.revision,intent:{goal:'Monthly renewal',consumptionRequirements:[{scenario:'BI review'}]}})}
      }else if(value.contentHash&&value.goal){
        name='agreement_save_draft'
        args={demandId,requestJson:JSON.stringify({commandId:'draft',idempotencyKey:'draft',expectedRevision:this.bpRevision+1,intentRevision:value.revision,intentHash:value.contentHash,components:[{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{month:'required'}}]})}
      }
      if(name){
        const id=brandString<ToolCallId>('bp-'+name)
        const argumentsDelta=JSON.stringify(args)
        yield {type:'block-start',index:0,blockType:'tool-call'}
        yield {type:'tool-call-delta',index:0,id,name,argumentsDelta}
        yield {type:'block-end',index:0,block:{type:'tool-call',id,name,arguments:argumentsDelta}}
        yield {type:'usage',usage:{inputTokens:11,outputTokens:3}}
        yield {type:'finish',reason:{kind:'tool-calls'}}
        return
      }
      if(!value||value.authorized!==false||(!Array.isArray(value.packages)&&!value.demand))throw Error('Unexpected BP draft result')
    }
    if (toolResult === undefined) {
      const reasoning = 'Inspecting the task before the tool call.'
      const args = JSON.stringify({ demandId: 'agent-demand' })
      yield { type: 'block-start', index: 0, blockType: 'reasoning' }
      yield { type: 'reasoning-delta', index: 0, text: reasoning }
      yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: reasoning } }
      yield { type: 'block-start', index: 1, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 1, id: brandString<ToolCallId>('cli-smoke-call'), name: 'requirement_context_analyze', argumentsDelta: args }
      yield { type: 'block-end', index: 1, block: { type: 'tool-call', id: brandString<ToolCallId>('cli-smoke-call'), name: 'requirement_context_analyze', arguments: args } }
      yield { type: 'usage', usage: { inputTokens: 11, outputTokens: 3, cacheReadTokens: 2 } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }

    if(process.env.WORKBENCH_CRASH_AFTER_TOOL_START==='1')throw new Error('Crash fixture missed interruption boundary')
    const toolText = toolResult.content
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('')
    const reply = toolText.trim()
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: reply }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: reply } }
    yield { type: 'usage', usage: { inputTokens: 7, outputTokens: 5, reasoningTokens: 1 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

export const name = 'workbench-mock-llm'
export const inject = ['llm', 'tools', 'sessions']

/** Register the keyless `workbench-mock` adapter and select `off` effort for the step after a tool call. */
export function apply(ctx: Context): void {
  ctx.llm.registerAdapter(['workbench-mock'], new WorkbenchMockAdapter())
  ctx.on('session/event',(session,event)=>{
    if(process.env.WORKBENCH_CRASH_AFTER_TOOL_START!=='1'||event.type!=='tool/call')return
    void (async()=>{
      await ctx.sessions.flush(session)
      const history=await session.readEvents()
      const {writeFile}=await import('node:fs/promises')
      await writeFile('workbench-crash-prefix.json',JSON.stringify(history),{mode:0o600})
      process.kill(process.pid,'SIGKILL')
    })().catch(error=>{console.error(error);process.exit(91)})
  })
  ctx.on('tools/execute', async (exec, next) => {
    if(process.env.WORKBENCH_CRASH_AFTER_TOOL_START==='1')await new Promise<never>(()=>{})
    const result = await next()
    const current = exec.agent === undefined ? undefined : exec.agent.model.current()
    if (exec.agent !== undefined && current !== undefined) {
      exec.agent.model.select({ provider: current.provider, model: current.model, reasoningEffort: OFF })
    }
    return result
  })
}
