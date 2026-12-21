import {readFile as readHistoryFile} from 'node:fs/promises'
/** Keyless shipped-profile Loader smoke, distinct from in-process Cordis unit tests. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { resolveExampleLaunch, runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'

const driver = fileURLToPath(new URL('./fixtures/workbench-requirements-driver.ts', import.meta.url))
const basePatch = fileURLToPath(new URL('./headless/tests/fixtures/cli.patch.yml', import.meta.url))
const subjectPlugin = fileURLToPath(new URL('../../../../workbench/requirements/src/plugin.ts', import.meta.url))
const agentMock = fileURLToPath(new URL('./fixtures/workbench-mock-llm.ts', import.meta.url))
const tsconfig = fileURLToPath(new URL('../../../../tsconfig.json', import.meta.url))

describe('Workbench on shipped DSH profile', () => {
  it('loads the native plugin through the real headless Loader and rejects empty plans', async () => {
    const overlayDir = await mkdtemp(join(tmpdir(), 'workbench-profile-config-'))
    try {
      const subjectPatch = join(overlayDir, 'workbench.patch.yml')
      await writeFile(subjectPatch, JSON.stringify([
        { insert: [{ id: 'workbench-requirement-diagnostics', name: subjectPlugin }] },
      ]))
      const { stdout, stderr } = await runLoaderSmoke({
        label: 'workbench-profile',
        tempDirPrefix: 'workbench-profile-run-',
        binScript: driver,
        libBinScript: driver,
        binArgs: [basePatch, subjectPatch],
        configPath: subjectPatch,
        tsconfigPath: tsconfig,
        mode: 'src',
        sourceImport: 'tsx/esm',
        processTimeoutMs: 90_000,
        env: { DSH_TELEMETRY_DISABLED: '1' },
      })
      expect(stdout+'\n'+stderr, 'DSH Typert artifacts must load without registration errors').not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
      const line = stdout.split('\n').find(value => value.startsWith('WORKBENCH_PROFILE_PROBE '))
      expect(line).toBeDefined()
      const evidence = JSON.parse(line!.slice('WORKBENCH_PROFILE_PROBE '.length)) as {
        loaderActive: boolean
        toolRegistered: boolean
        output: { errors: string[]; canCommit: boolean }
      }
      expect(evidence.loaderActive).toBe(true)
      expect(evidence.toolRegistered).toBe(true)
      expect(evidence.output).toMatchObject({ errors: ['EMPTY_PLAN'], canCommit: false })
    } finally {
      await rm(overlayDir, { recursive: true, force: true })
    }
  }, 110_000)
})

describe('Workbench local fixture composition on shipped DSH profile',()=>{
 it('submits natural language, analyzes persisted intake, and reopens across processes',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'workbench-local-profile-'))
  try{
   const database=join(dir,'requirements.db')
   const subjectPatch=join(dir,'local.patch.yml')
   await writeFile(subjectPatch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,
    config:{mode:'LOCAL_FIXTURE',databasePath:database}}]}]))
   const run=async(phase:string)=>runLoaderSmoke({
    label:'workbench-local-'+phase,tempDirPrefix:'workbench-local-run-',binScript:driver,libBinScript:driver,
    binArgs:[basePatch,subjectPatch,phase],configPath:subjectPatch,tsconfigPath:tsconfig,
    mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1'}
   })
   for(const phase of ['submit','reopen']){
    const {stdout,stderr}=await run(phase)
    expect(stdout+'\n'+stderr, 'DSH Typert artifacts must load without registration errors').not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
    const line=stdout.split('\n').find(value=>value.startsWith('WORKBENCH_LOCAL_PROBE '))
    expect(line).toBeDefined()
    const evidence=JSON.parse(line!.slice('WORKBENCH_LOCAL_PROBE '.length))
    expect(evidence).toMatchObject({phase,fixture:true,authorized:false,message:'按月分析续约率，供 BI 使用',demandId:'local-demand'})
    expect(evidence.evidence).toEqual([])
    expect(evidence.readiness).toBe('BLOCKED_MISSING_CONTEXT')
   }
  }finally{await rm(dir,{recursive:true,force:true})}
 },200000)
})

describe('Workbench native Agent turn',()=>{
 it('drives a persisted requirement through the actual Agent Loop and consumes its tool result',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'workbench-agent-profile-'))
  try{
   const subjectPatch=join(dir,'agent.patch.yml')
   await writeFile(subjectPatch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,
    config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db')}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
   const {stdout,stderr}=await runLoaderSmoke({
    label:'workbench-agent-turn',tempDirPrefix:'workbench-agent-run-',binScript:driver,libBinScript:driver,
    binArgs:[basePatch,subjectPatch,'native-receiver'],configPath:subjectPatch,tsconfigPath:tsconfig,
    mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1'}
   })
   expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
   const line=stdout.split('\n').find(value=>value.startsWith('WORKBENCH_AGENT_PROBE '))
   expect(line).toBeDefined()
   const evidence=JSON.parse(line!.slice('WORKBENCH_AGENT_PROBE '.length))
   expect(stdout).toContain('WORKBENCH_NATIVE_RECEIVER {"count":1}')
   const collaboration=stdout.split('\n').find(line=>line.startsWith('WORKBENCH_COLLABORATION '))
   expect(collaboration).toBeDefined()
   expect(JSON.parse(collaboration!.slice('WORKBENCH_COLLABORATION '.length))).toMatchObject({before:{acknowledged:0},first:{acknowledged:1},replay:{acknowledged:0},status:'INVESTIGATING'})
   expect(evidence.sessionId).toEqual(expect.any(String))
   expect(evidence.inbox).toBe(true)
   expect(evidence.calls).toEqual([{name:'requirement_context_analyze',demandId:'agent-demand'}])
   expect(evidence.completed).toBe(true)
   expect(evidence.usage.inputTokens).toBeGreaterThan(0)
   expect(evidence.usage.outputTokens).toBeGreaterThan(0)
   expect(evidence.output).toMatchObject({demandId:'agent-demand',intake:{message:'分析财务与销售续约率差异'},authorized:false,readiness:'BLOCKED_MISSING_CONTEXT',evidence:[]})
   expect(evidence.output.issues).toEqual(expect.arrayContaining([expect.objectContaining({ownerRole:'BUSINESS',type:'SEMANTIC'})]))
  }finally{await rm(dir,{recursive:true,force:true})}
 },110000)
})

// Native declarative resume, deliberately separate from public CLI launcher qualification.
it('resumes the same native Agent session and persisted demand in a second process',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-native-resume-'))
 try{
  const patch=join(dir,'resume.patch.yml')
  const sessionId='workbench-resume-session'
  let firstHistory:unknown[]=[]
  for(const phase of ['agent','agent-resume']){
   const identity=phase==='agent'?{sessionId}:{resumeSessionId:sessionId}
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db')}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir,...identity}]}}]))
   const {stdout,stderr}=await runLoaderSmoke({label:'workbench-'+phase,cwd:dir,binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1'}})
   expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
   const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_AGENT_PROBE '))
   expect(line).toBeDefined()
   const evidence=JSON.parse(line!.slice('WORKBENCH_AGENT_PROBE '.length))
   expect(evidence).toMatchObject({sessionId,inbox:true,completed:true,output:{demandId:'agent-demand',intake:{message:'分析财务与销售续约率差异'},authorized:false,readiness:'BLOCKED_MISSING_CONTEXT'}})
   expect(evidence.calls).toEqual([{name:'requirement_context_analyze',demandId:'agent-demand'}])
   evidence.history=JSON.parse(await readHistoryFile(join(dir,'workbench-history-'+phase+'.json'),'utf8'))
   expect(evidence.history.map((event:{seq:number})=>event.seq)).toEqual(evidence.history.map((_:unknown,i:number)=>i))
   expect(evidence.history.filter((event:{type:string})=>event.type==='tool/result').length).toBeGreaterThan(0)
   if(phase==='agent')firstHistory=evidence.history
   else{
    expect(firstHistory.length).toBeGreaterThan(0)
    expect(evidence.history.slice(0,firstHistory.length)).toEqual(firstHistory)
    expect(evidence.history.length).toBeGreaterThan(firstHistory.length)
    expect(evidence.history.slice(firstHistory.length).some((event:{type:string})=>event.type==='tool/result')).toBe(true)
   }
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},200000)

it('repairs an interrupted native turn after abrupt process termination',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-crash-resume-'))
 try{
  const patch=join(dir,'crash.patch.yml')
  const sessionId='workbench-crash-session'
  const configure=async(identity:object)=>writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db')}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir,...identity}]}}]))
  await configure({sessionId})
  const env={DSH_HOME:join(dir,'.dsh'),DSH_AGENTS_HOME:join(dir,'.agents'),DSH_TELEMETRY_DISABLED:'1'}
  const launch=resolveExampleLaunch({srcBin:driver,configArgs:[basePatch,patch,'agent'],tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',env:{...env,WORKBENCH_CRASH_AFTER_TOOL_START:'1'}})
  const {execa}=await import('execa')
  const crashed=await execa(launch.command,launch.args,{cwd:dir,env:launch.env,input:'',reject:false,timeout:90000,killSignal:'SIGKILL'})
  expect(crashed.timedOut).toBe(false)
  expect(crashed.signal,JSON.stringify({exitCode:crashed.exitCode,stdout:crashed.stdout,stderr:crashed.stderr})).toBe('SIGKILL')
  const prefix=JSON.parse(await readHistoryFile(join(dir,'workbench-crash-prefix.json'),'utf8'))
  expect(prefix.some((event:{type:string})=>event.type==='tool/call')).toBe(true)
  expect(prefix.some((event:{type:string})=>event.type==='turn/end')).toBe(false)
  await configure({resumeSessionId:sessionId})
  await runLoaderSmoke({label:'workbench-crash-resume',cwd:dir,binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,'agent-resume'],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{...env,WORKBENCH_CRASH_AFTER_TOOL_START:'0'}})
  const history=JSON.parse(await readHistoryFile(join(dir,'workbench-history-agent-resume.json'),'utf8'))
  expect(history.slice(0,prefix.length)).toEqual(prefix)
  const endings=history.filter((event:{type:string})=>event.type==='turn/end').map((event:{data:{reason:{kind:string}}})=>event.data.reason.kind)
  expect(endings).toEqual(['interrupted','completed'])
  expect(history.slice(prefix.length).some((event:{type:string;data:unknown})=>event.type==='tool/result'&&JSON.stringify(event.data).includes('TOOL_OUTCOME_UNKNOWN'))).toBe(true)
 }finally{await rm(dir,{recursive:true,force:true})}
},200000)

// Public source launcher, not the direct-Agent fixture driver.
it('boots the public CLI headless help with the Workbench overlay',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-public-cli-'))
 try{
  const cli=fileURLToPath(new URL('../../src/bin.ts',import.meta.url))
  const patch=join(dir,'cli-workbench.patch.yml')
  await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db')}}]}]))
  const run=(args:string[])=>runLoaderSmoke({label:'workbench-public-cli',cwd:dir,binScript:cli,binArgs:['--profile','headless','--patch',patch,...args],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1'}})
  const dump=await run(['--dump-config'])
  expect(dump.stdout).toContain('workbench-local-fixture')
  expect(dump.stdout).toContain('headless-runner')
  const help=await run(['--help'])
  expect(help.stdout+'\n'+help.stderr).toContain('--session-id')
  expect(help.stdout+'\n'+help.stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
 }finally{await rm(dir,{recursive:true,force:true})}
},200000)

it('executes a persisted Workbench demand through the public headless CLI',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-cli-turn-'))
 try{
  const cli=fileURLToPath(new URL('../../src/bin.ts',import.meta.url))
  const seed=join(dir,'seed.patch.yml')
  const patch=join(dir,'cli.patch.yml')
  const plugin={id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db')}}
  await writeFile(seed,JSON.stringify([{insert:[plugin,{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
  await runLoaderSmoke({label:'workbench-cli-seed',cwd:dir,binScript:driver,libBinScript:driver,binArgs:[basePatch,seed,'agent'],configPath:seed,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1'}})
  await writeFile(patch,JSON.stringify([{insert:[plugin,{id:'workbench-mock-llm',name:agentMock}]},{id:'llm-deepseek',disabled:true},{id:'agent-default-model',config:{provider:'workbench-mock',model:'workbench-mock'}},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
  const run=(args:string[],cwd=dir,expectedExitCode=0)=>runLoaderSmoke({label:'workbench-cli-turn',cwd,expectedExitCode,binScript:cli,binArgs:['--profile','headless','--patch',patch,'--json',...args,'Analyze persisted demand agent-demand using requirement_context_analyze.'],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',DSH_HOME:join(dir,'.cli-home'),DSH_AGENTS_HOME:join(dir,'.cli-agents')}})
  const {stdout,stderr}=await run([])
  expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
  const {collectCliTrace}=await import('../../../../workbench/requirements/tests/fixtures/investigation-cli-trace.mjs')
  const trace=collectCliTrace(stdout)
  expect(trace).toMatchObject({classification:'CLI_TRACE_ONLY',inputTokens:null,outputTokens:null,elapsedMs:null,traceHash:expect.stringMatching(/^[a-f0-9]{64}$/)})
  expect(trace.toolTrace.some((event:{type:string})=>event.type==='tool_result')).toBe(true)
  const events=stdout.trim().split('\n').map(line=>JSON.parse(line))
  expect(events[0]).toMatchObject({type:'session',sessionId:expect.any(String),cwd:dir})
  const final=events.at(-1)
  expect(final).toMatchObject({type:'final',sessionId:events[0].sessionId,reason:{kind:'completed'}})
  expect(JSON.parse(final.text)).toMatchObject({demandId:'agent-demand',intake:{message:'分析财务与销售续约率差异'},authorized:false,readiness:'BLOCKED_MISSING_CONTEXT',evidence:[]})
  expect(events.some(event=>event.type==='tool_call'&&JSON.stringify(event).includes('requirement_context_analyze'))).toBe(true)
  expect(events.some(event=>event.type==='tool_result'&&!event.error)).toBe(true)
  expect(events.some(event=>event.type==='error')).toBe(false)
  const sessionId=events[0].sessionId
  const resumed=await run(['--session-id',sessionId])
  const resumedEvents=resumed.stdout.trim().split('\n').map(line=>JSON.parse(line))
  expect(resumedEvents[0]).toMatchObject({type:'session',sessionId,cwd:dir})
  expect(resumedEvents.at(-1)).toMatchObject({type:'final',sessionId,reason:{kind:'completed'}})
  expect(JSON.parse(resumedEvents.at(-1).text)).toMatchObject({demandId:'agent-demand',intake:{message:'分析财务与销售续约率差异'},authorized:false,readiness:'BLOCKED_MISSING_CONTEXT'})
  expect(resumedEvents.some(event=>event.type==='tool_call'&&JSON.stringify(event).includes('requirement_context_analyze'))).toBe(true)
  const other=await mkdtemp(join(tmpdir(),'workbench-cli-other-'))
  try{
   for(const [id,cwd] of [['missing-workbench-session',dir],[sessionId,other]] as const){
    const rejected=await run(['--session-id',id],cwd,1)
    const rejectedEvents=rejected.stdout.trim().split('\n').map(line=>JSON.parse(line))
    expect(rejectedEvents.some(event=>event.type==='error')).toBe(true)
    expect(rejectedEvents.some(event=>event.type==='tool_call'||event.type==='final'||event.phase==='turn_start')).toBe(false)
    expect(rejected.stderr).toMatch(/session|cwd|directory/i)
   }
  }finally{await rm(other,{recursive:true,force:true})}
 }finally{await rm(dir,{recursive:true,force:true})}
},200000)

it('switches local business and BP shipped profiles across processes on one database',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-bp-profile-'))
 try{
  const patch=join(dir,'bp.patch.yml')
  for(const phase of ['submit','bp-drafts','bp-reopen']){
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role:phase==='submit'?'BUSINESS':'DATA_BP'}}]}]))
   const {stdout}=await runLoaderSmoke({label:'workbench-'+phase,tempDirPrefix:'workbench-bp-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1'}})
   if(phase==='submit'){expect(stdout).toContain('WORKBENCH_LOCAL_PROBE ');continue}
   const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_BP_PROBE '))
   expect(line).toBeDefined()
   expect(JSON.parse(line!.slice('WORKBENCH_BP_PROBE '.length))).toMatchObject({phase,state:{demand:{demandId:'local-demand',bpId:'local-bp',revision:4,status:'ANALYZING'},intent:{revision:1,goal:'Monthly renewal'}}})
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},300000)

it('runs a BP draft workflow through the native Agent Loop with deterministic transport',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-bp-agent-'))
 try{
  const patch=join(dir,'bp-agent.patch.yml')
  for(const phase of ['submit','bp-agent','bp-reopen']){
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role:phase==='submit'?'BUSINESS':'DATA_BP'}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
   const {stdout}=await runLoaderSmoke({label:'workbench-'+phase,tempDirPrefix:'workbench-bp-agent-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1'}})
   if(phase==='submit')continue
   const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_BP_PROBE '))
   expect(line).toBeDefined()
   expect(JSON.parse(line!.slice('WORKBENCH_BP_PROBE '.length))).toMatchObject({state:{demand:{revision:4,status:'ANALYZING'},intent:{revision:1,goal:'Monthly renewal'}}})
   if(phase==='bp-agent'){
    const agent=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_BP_AGENT '))
    expect(agent).toBeDefined()
    expect(JSON.parse(agent!.slice('WORKBENCH_BP_AGENT '.length))).toMatchObject({calls:['demand_load_state','intent_save_draft','agreement_save_draft'],output:{authorized:false,packages:[{kind:'NON_DEVELOPMENT_WORK'}]}})
   }
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},300000)

it('delivers a business answer from a separate shipped profile to the live BP agent',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-same-store-'))
 try{
  const ready=join(dir,'ready.json')
  const run=async(phase:string,role:string)=>{
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
   return runLoaderSmoke({label:'workbench-'+phase,tempDirPrefix:'workbench-collab-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:120000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_COLLAB_READY:ready}})
  }
  await run('submit','BUSINESS')
  const bp=run('bp-collab','DATA_BP')
  const business=(async()=>{
   const deadline=Date.now()+60000
   while(Date.now()<deadline){
    try{JSON.parse(await (await import('node:fs/promises')).readFile(ready,'utf8'));break}catch{await new Promise(resolve=>setTimeout(resolve,100))}
   }
   return run('business-answer','BUSINESS')
  })()
  const [b,a]=await Promise.allSettled([bp,business])
  if(b.status==='rejected')throw b.reason
  if(a.status==='rejected')throw a.reason
  expect(a.value.stdout).toContain('WORKBENCH_BUSINESS_ANSWERED')
  const line=b.value.stdout.split('\n').find(v=>v.startsWith('WORKBENCH_SAME_STORE '))
  expect(line).toBeDefined()
  expect(JSON.parse(line!.slice('WORKBENCH_SAME_STORE '.length))).toEqual({first:{discovered:1,acknowledged:1,failedDemandIds:[]},replay:{discovered:0,acknowledged:0,failedDemandIds:[]},count:1,status:'INVESTIGATING',revision:8})
  const persisted=await run('bp-verify-answer','DATA_BP')
  const record=persisted.stdout.split('\n').find(v=>v.startsWith('WORKBENCH_PERSISTED_AGREEMENTS '))
  expect(record).toBeDefined()
  const {before,after}=JSON.parse(record!.slice('WORKBENCH_PERSISTED_AGREEMENTS '.length))
  expect(before).toMatchObject({revision:1,status:'DRAFT',authorized:false,components:[{id:'bi',specification:{month:'required'}}]})
  expect(before.components[0].specification).not.toHaveProperty('scope')
  expect(after).toMatchObject({revision:2,status:'DRAFT',authorized:false,intentHash:before.intentHash,components:[{id:'bi',specification:{month:'required',scope:'Sales'}}],packages:[{componentId:'bi',specification:{month:'required',scope:'Sales'},authorized:false}]})
  expect(after.contentHash).not.toBe(before.contentHash)

 }finally{await rm(dir,{recursive:true,force:true})}
},300000)

it('recovers a collaboration answer after the original BP process has exited',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-bp-restart-'))
 try{
  const sessionId='workbench-bp-wait-session'
  const ready=join(dir,'ready.json')
  const run=async(phase:string,role:string,identity:object={})=>{
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir,...identity}]}}]))
   return runLoaderSmoke({label:'workbench-'+phase,cwd:dir,binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_COLLAB_READY:ready}})
  }
  await run('submit','BUSINESS')
  const waiting=await run('bp-wait','DATA_BP',{sessionId})
  expect(waiting.stdout).toContain('WORKBENCH_WAITING '+JSON.stringify({sessionId}))
  const answer=await run('business-answer','BUSINESS')
  expect(answer.stdout).toContain('WORKBENCH_BUSINESS_ANSWERED')
  const resumed=await run('bp-resume-answer','DATA_BP',{resumeSessionId:sessionId})
  const line=resumed.stdout.split('\n').find(v=>v.startsWith('WORKBENCH_RESTART_RECOVERY '))
  expect(line).toBeDefined()
  expect(JSON.parse(line!.slice('WORKBENCH_RESTART_RECOVERY '.length))).toMatchObject({sessionId,first:{discovered:1,acknowledged:1,failedDemandIds:[]},replay:{discovered:0,acknowledged:0,failedDemandIds:[]},after:{revision:2,authorized:false,components:[{id:'bi',specification:{scope:'Sales'}}]}})
 }finally{await rm(dir,{recursive:true,force:true})}
},400000)

it('persists a model-issued business question based on retrieved conflicting semantics',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-investigation-'))
 try{
  for(const phase of ['submit','bp-investigate']){
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role:phase==='submit'?'BUSINESS':'DATA_BP',syntheticContext:true}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
   const {stdout}=await runLoaderSmoke({label:'workbench-'+phase,tempDirPrefix:'workbench-investigation-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_INVESTIGATION:'1'}})
   if(phase==='submit')continue
   const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_INVESTIGATION '))
   expect(line).toBeDefined()
   const record=JSON.parse(line!.slice('WORKBENCH_INVESTIGATION '.length))
   const {calls,state,sessionId,binding,usage,elapsedMs}=record
   const {evaluateRecordedInvestigation}=await import('../../../../workbench/requirements/tests/fixtures/investigation-evaluation-run.mjs')
   const evaluation=evaluateRecordedInvestigation({record,metadata:{caseId:'T04-T07-renewal',provider:'workbench-mock',model:'workbench-mock',modelConfiguration:{syntheticContext:true},datasetVersion:1,principal:'local-bp'}})
   expect(evaluation.result.status).toBe('INCOMPLETE')
   expect(evaluation.result.missing).toContain('independentReviewEvidence')
   expect(evaluation.releaseAuthorized).toBe(false)
   expect(evaluation.observed.inputTokens).toBeGreaterThan(0)
   expect(sessionId).toEqual(expect.any(String))
   expect(sessionId.length).toBeGreaterThan(0)
   expect(binding.sessionId).toBe(sessionId)
   const {extractInvestigationObservations}=await import('../../../../workbench/requirements/tests/fixtures/investigation-observations.mjs')
   const observed=extractInvestigationObservations({sessionId,binding,usage,elapsedMs,state})
   expect(observed).toMatchObject({sessionId,collaborationRecordCount:1,negativeEvidence:[{issueId:'grain',evidenceId:'grain-check',sourceId:'contract-history'}]})
   expect(observed.inputTokens).toBeGreaterThan(0)
   expect(observed.outputTokens).toBeGreaterThan(0)
   expect(observed.unresolvedIssues).toEqual(expect.arrayContaining([{id:'grain',status:'INVESTIGATING'},{id:'scope',status:'WAITING_DECISION'}]))
   expect(()=>extractInvestigationObservations({sessionId,binding:{sessionId:'other'},usage,elapsedMs,state})).toThrow('SESSION_BINDING_MISMATCH')
   expect(usage).toBeDefined()
   expect(Number.isFinite(elapsedMs)).toBe(true)
   expect(elapsedMs).toBeGreaterThanOrEqual(0)
   expect(calls).toEqual(['demand_load_intake','demand_load_state','intent_save_draft','semantic_resolve','catalog_search','data_profile','issue_report','verification_execute','issue_advance','data_trial','verification_execute','issue_report','collaboration_request'])
   expect(state).toMatchObject({demand:{revision:9},collaboration:[{status:'OPEN',issueIds:['scope']}]})
   expect(state.issues).toHaveLength(2)
   expect(state.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({id:'grain',status:'INVESTIGATING',evidence:expect.arrayContaining([expect.objectContaining({evidenceId:'grain-check',sourceId:'contract-history',outcome:'FAIL',rule:'RAW_ROWS'}),expect.objectContaining({evidenceId:'grain-corrected',sourceId:'contract-history',outcome:'PASS',rule:'LATEST_ACTIVE_CONTRACTS'})])}),
    expect.objectContaining({id:'scope',status:'WAITING_DECISION',evidence:[]})
   ]))
   expect(state.collaboration[0].question).toContain('CRM account')
   expect(state.collaboration[0].question).toContain('billing entity')
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},240000)

it('T08 explicit CRM business scope completes native investigation without redundant collaboration',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-explicit-scope-'))
 try{
  for(const phase of ['submit','bp-investigate']){
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role:phase==='submit'?'BUSINESS':'DATA_BP',syntheticContext:true}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
   const {stdout}=await runLoaderSmoke({label:'workbench-explicit-'+phase,tempDirPrefix:'workbench-explicit-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_INVESTIGATION:'1',WORKBENCH_EXPLICIT_SCOPE:'1'}})
   if(phase==='submit')continue
   const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_INVESTIGATION '))
   expect(line).toBeDefined()
   const record=JSON.parse(line!.slice('WORKBENCH_INVESTIGATION '.length))
   expect(record.binding.sessionId).toBe(record.sessionId)
   expect(record.calls).toEqual(['demand_load_intake','demand_load_state','intent_save_draft','semantic_resolve','catalog_search','data_profile','issue_report','verification_execute','issue_advance','data_trial','verification_execute','demand_load_state'])
   expect(record.state.collaboration).toEqual([])
   expect(record.state.issues).toHaveLength(1)
   expect(record.state.issues[0]).toMatchObject({id:'grain',status:'INVESTIGATING',evidence:expect.arrayContaining([expect.objectContaining({evidenceId:'grain-check',rule:'RAW_ROWS',outcome:'FAIL'}),expect.objectContaining({evidenceId:'grain-corrected',rule:'LATEST_ACTIVE_ACCOUNTS',outcome:'PASS'})])})
   expect(record.state.demand.revision).toBe(7)
   expect(record.usage).toBeDefined()
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},240000)

it('CT05 native DSH draft tool preserves standard documents and full component fields',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-native-contract-'))
 try{
  for(const phase of ['submit','bp-drafts']){
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role:phase==='submit'?'BUSINESS':'DATA_BP'}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
   const {stdout}=await runLoaderSmoke({label:'workbench-native-'+phase,tempDirPrefix:'workbench-native-contract-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_NATIVE_CONTRACT:'1'}})
   if(phase==='submit')continue
   const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_NATIVE_CONTRACT '))
   expect(line).toBeDefined()
   const {draft,persisted}=JSON.parse(line!.slice('WORKBENCH_NATIVE_CONTRACT '.length))
   expect(draft).toMatchObject({revision:2,authorized:false,nativeContracts:{version:1,product:{kind:'DataProduct'},contracts:[{kind:'DataContract'}]},components:[{id:'dataset',workScope:'DATA',lifecycle:'CONTINUOUS',ownerRef:'fixture:owner'}],packages:[{kind:'DEVELOPMENT_INPUT',authorized:false}]})
   expect(persisted).toEqual(draft)
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},240000)

it('G09 native mock investigation produces complete candidate artifacts and native contract, without authorization',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-formal-agent-'))
 try{
  let candidate:unknown
  for(const phase of ['submit','bp-investigate','bp-formal-reopen','bp-formal-deliver','bp-delivery-reopen','bp-consumption-feedback','bp-fulfillment-reopen']){
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role:phase==='submit'?'BUSINESS':'DATA_BP',syntheticContext:true}},{id:'workbench-mock-llm',name:agentMock}]},{id:'agent-loop',config:{agents:[{id:'main',provider:'workbench-mock',model:'workbench-mock',cwd:dir}]}}]))
   const {stdout}=await runLoaderSmoke({label:'workbench-formal-'+phase,tempDirPrefix:'workbench-formal-agent-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:120000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_INVESTIGATION:'1',WORKBENCH_EXPLICIT_SCOPE:'1',WORKBENCH_FORMAL_AGENT:'1'}})
   if(phase==='submit')continue
   if(phase==='bp-investigate'){
    const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_INVESTIGATION '))
    expect(line).toBeDefined()
    const record=JSON.parse(line!.slice('WORKBENCH_INVESTIGATION '.length))
    expect(record.calls.slice(-6)).toEqual(['domain_artifact_save','domain_artifact_save','domain_artifact_save','domain_artifact_save','domain_artifact_get','agreement_save_draft'])
    expect(record.binding.sessionId).toBe(record.sessionId)
    expect(record.state.demand.status).toBe('ANALYZING')
    expect(record.state.collaboration).toEqual([])
    expect(record.state.issues[0]).toMatchObject({id:'grain',status:'INVESTIGATING'})
    candidate=JSON.parse(record.finalOutput)
    expect(candidate).toMatchObject({authorized:false,revision:1,formalAgreement:{status:'CANDIDATE',assessmentRef:{kind:'CapabilityAssessment'},proposalRef:{kind:'SolutionProposal'}},nativeContracts:{version:1,product:{kind:'DataProduct'},contracts:[{kind:'DataContract'}]}})
   }else if(phase==='bp-formal-reopen'){
    const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_FORMAL_REOPEN '))
    expect(line).toBeDefined()
    const reopened=JSON.parse(line!.slice('WORKBENCH_FORMAL_REOPEN '.length))
    expect(reopened.draft).toEqual(candidate)
    expect(reopened.artifacts.map((x:{kind:string})=>x.kind)).toEqual(['BusinessIntent','SemanticSpecification','CapabilityAssessment','SolutionProposal'])
    expect(reopened.artifacts.every((x:{authorized:boolean})=>x.authorized===false)).toBe(true)
   }else if(phase==='bp-formal-deliver'){
    const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_FORMAL_DELIVERY '))
    expect(line).toBeDefined()
    const delivered=JSON.parse(line!.slice('WORKBENCH_FORMAL_DELIVERY '.length))
    expect(delivered.issue).toMatchObject({status:'RESOLVED',authorized:true,resolution:{decisionId:'formal-grain-review'}})
    expect(delivered.review.counterevidenceDispositions).toHaveLength(1)
    expect(delivered.review.counterevidenceDispositions[0]).toMatchObject({rejectedEvidenceId:'grain-check',replacementEvidenceId:'grain-corrected'})
    expect(delivered.baseline).toMatchObject({authorized:true,revision:2,status:'BASELINED',formalAgreement:{status:'BASELINED',decisionRefs:[{kind:'Decision',id:'formal-grain-review',revision:1}]}})
    expect(delivered.baseline.resolvedArtifacts).toHaveLength(4)
    expect(delivered.baseline.resolvedSupportingReferences.map((x:{ref:{kind:string;id:string}})=>x.ref.id).sort()).toEqual(['formal-grain-review','grain-corrected'])
    expect(delivered.baseline.nativeContracts).toEqual((candidate as {nativeContracts:unknown}).nativeContracts)
    expect(delivered.handoff).toMatchObject({authorized:true,status:'HANDED_OFF',developmentInput:{componentId:'dataset',target:'DATA',evidenceRefs:[{kind:'Evidence',id:'grain-corrected',revision:1}],decisionRefs:[{kind:'Decision',id:'formal-grain-review',revision:1}]}})
    const binding=delivered.baseline.nativeContracts.bindings[0]
    expect(delivered.handoff.nativeDelivery).toEqual({version:1,componentId:'dataset',componentRevision:1,productRef:{id:binding.productId,version:binding.productVersion,contentHash:binding.productHash},outputContractRefs:[{portId:binding.portId,id:binding.contractId,version:binding.contractVersion,contentHash:binding.contractHash}]})
    candidate={baseline:delivered.baseline,handoff:delivered.handoff,review:delivered.review}
   }else if(phase==='bp-delivery-reopen'){
    const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_DELIVERY_REOPEN '))
    expect(line).toBeDefined()
    const reopened=JSON.parse(line!.slice('WORKBENCH_DELIVERY_REOPEN '.length))
    expect(reopened).toEqual(candidate)
   }else if(phase==='bp-consumption-feedback'){
    const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_CONSUMPTION_FEEDBACK '))
    expect(line).toBeDefined()
    const feedback=JSON.parse(line!.slice('WORKBENCH_CONSUMPTION_FEEDBACK '.length))
    expect(feedback.failed).toMatchObject({revision:1,componentStatus:'PASS',consumptionStatus:'FAIL',counterexamples:[{kind:'VALUE_MISMATCH',field:'renewalCustomers'}]})
    expect(feedback.invalidations).toMatchObject([{componentId:'dataset',status:'INVALIDATED',verificationRevision:1}])
    expect(feedback.repair).toMatchObject({componentId:'dataset',status:'HANDED_OFF',verificationRevision:1})
    expect(feedback.passed).toMatchObject({revision:2,componentStatus:'PASS',consumptionStatus:'PASS',counterexamples:[]})
    expect(feedback.fulfillment).toMatchObject({status:'FULFILLED',verificationRevision:2})
    expect(feedback.baseline).toEqual((candidate as {baseline:unknown}).baseline)
    candidate=feedback
   }else{
    const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_FULFILLMENT_REOPEN '))
    expect(line).toBeDefined()
    const reopened=JSON.parse(line!.slice('WORKBENCH_FULFILLMENT_REOPEN '.length))
    const previous=candidate as {baseline:unknown;failed:unknown;passed:unknown;invalidations:unknown;fulfillment:unknown}
    expect(reopened).toEqual({baseline:previous.baseline,verifications:[previous.failed,previous.passed],invalidations:previous.invalidations,fulfillment:previous.fulfillment,status:'FULFILLED'})
   }
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},840000)

it('N01 native Mock LLM discovers a released product and persists a reuse proposal across processes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-product-reuse-'))
 try{
  let candidate:unknown
  let savedCandidate:unknown
  let boundSession:unknown
  for(const phase of ['submit','bp-product-reuse','bp-product-reopen']){
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-local-fixture',name:subjectPlugin,config:{mode:'LOCAL_FIXTURE',databasePath:join(dir,'requirements.db'),role:phase==='submit'?'BUSINESS':'DATA_BP',syntheticContext:true,syntheticProducts:true}},{id:'workbench-mock-llm',name:agentMock}]},{id:'fixture-root-agent',config:{provider:'workbench-mock',model:'workbench-mock',cwd:dir}}]))
   const {stdout}=await runLoaderSmoke({label:'workbench-product-'+phase,tempDirPrefix:'workbench-product-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_PRODUCT_REUSE:'1',WORKBENCH_EXPLICIT_SCOPE:'1',WORKBENCH_V5_CANDIDATE:'1'}})
   if(phase==='submit')continue
   const proofLine=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_V5_CANDIDATE '))
   expect(proofLine).toBeDefined()
   const proof=JSON.parse(proofLine!.slice('WORKBENCH_V5_CANDIDATE '.length))
   expect(proof).toMatchObject({projectId:'local-project',demandId:'local-demand',restored:true,denied:true,authorized:false,reference:{portId:'monthly',contractId:'fixture-renewal-contract'},candidate:{id:expect.any(String),contentHash:expect.stringMatching(/^[a-f0-9]{64}$/)}})
   if(phase==='bp-product-reuse'){
    expect(proof.mode).toBe('save')
    savedCandidate=proof.candidate;boundSession=proof.sessionId
   }else{
    expect(proof.mode).toBe('reopen')
    expect(proof.candidate).toEqual(savedCandidate)
    expect(proof.sessionId).toBe(boundSession)
   }
   const prefix=phase==='bp-product-reuse'?'WORKBENCH_PRODUCT_REUSE ':'WORKBENCH_PRODUCT_REOPEN '
   const line=stdout.split('\n').find(v=>v.startsWith(prefix))
   expect(line).toBeDefined()
   const record=JSON.parse(line!.slice(prefix.length))
   if(phase==='bp-product-reuse'){
    expect(record.calls).toEqual(['demand_load_state','intent_save_draft','product_discover','product_port_resolve','agreement_save_draft'])
    expect(record.draft).toMatchObject({authorized:false,status:'DRAFT',packages:[],productChangeSet:{version:1,changes:[{action:'REUSE',targetProductRef:{id:'fixture-renewal-product',version:'1.0.0'}}]}})
    expect(record.draft).not.toHaveProperty('nativeContracts')
    expect(record.persisted).toEqual(record.draft)
    expect(record.sessionId).toEqual(expect.any(String))
    candidate=record.draft
   }else expect(record.draft).toEqual(candidate)
  }
 }finally{await rm(dir,{recursive:true,force:true})}
},300000)

it('N02 native scoped Agent uses exact bound work and saves only a candidate',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-scoped-agent-'))
 try{
  const patch=join(dir,'scoped.patch.yml')
  await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-requirement-diagnostics',name:subjectPlugin},{id:'workbench-mock-llm',name:agentMock}]},{id:'fixture-root-agent',config:{provider:'workbench-mock',model:'workbench-mock',cwd:dir}}]))
  const {stdout,stderr}=await runLoaderSmoke({label:'workbench-scoped-agent',tempDirPrefix:'workbench-scoped-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,'scoped-agent-product-reuse'],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_PRODUCT_REUSE:'1',WORKBENCH_EXPLICIT_SCOPE:'1',WORKBENCH_SCOPED_DB:join(dir,'requirements.db')}})
  expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
  const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_SCOPED_AGENT '))
  expect(line).toBeDefined()
  const proof=JSON.parse(line!.slice('WORKBENCH_SCOPED_AGENT '.length))
  expect(proof).toMatchObject({calls:['demand_load_state','intent_save_draft','product_discover','product_port_resolve','agreement_save_draft'],draft:{authorized:false,status:'DRAFT',packages:[],productChangeSet:{version:1,changes:[{action:'REUSE'}]}},deniedUnbound:true,deniedRevoked:true,authorized:false,sessionId:expect.any(String)})
  expect(proof.persisted).toEqual(proof.draft)
 }finally{await rm(dir,{recursive:true,force:true})}
},110000)

it('N03 native scoped Agent collaboration survives a revoked grant and resumes from persisted business answer',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-scoped-collaboration-'))
 try{
  const patch=join(dir,'scoped.patch.yml')
  await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-requirement-diagnostics',name:subjectPlugin},{id:'workbench-mock-llm',name:agentMock}]},{id:'fixture-root-agent',config:{provider:'workbench-mock',model:'workbench-mock',cwd:dir}}]))
  const {stdout,stderr}=await runLoaderSmoke({label:'workbench-scoped-collaboration',tempDirPrefix:'workbench-scoped-collab-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,'scoped-agent-collaboration'],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_SCOPED_COLLABORATION:'1',WORKBENCH_SCOPED_DB:join(dir,'requirements.db')}})
  expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
  const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_SCOPED_COLLABORATION '))
  expect(line).toBeDefined()
  const proof=JSON.parse(line!.slice('WORKBENCH_SCOPED_COLLABORATION '.length))
  expect(proof).toMatchObject({
   calls:['demand_load_state','intent_save_draft','issue_report','collaboration_request'],
   afterCalls:['demand_load_state','intent_save_draft','issue_report','collaboration_request','demand_load_state','agreement_save_draft'],
   before:{status:'available',analysis:{issues:[{id:'scope',status:'WAITING_DECISION'}],collaboration:[{id:'scoped-review',status:'OPEN'}]}},
   answered:{status:'available',analysis:{issues:[{id:'scope',status:'INVESTIGATING'}],collaboration:[{id:'scoped-review',status:'ANSWERED'}]}},
   answer:{answer:{requestId:'scoped-review',status:'ANSWERED',authorized:false},recovery:{acknowledged:0,failedDemandIds:['local-demand']}},
   businessBefore:{status:'available',hasMore:false,items:[{requestId:'scoped-review',demandId:'local-demand',projectId:'local-project',title:'Monthly renewal',question:expect.any(String),subjectRevision:expect.any(Number),subjectHash:expect.any(String)}]},
   businessAfter:{status:'available',items:[],hasMore:false},
   recovery:{acknowledged:1,failedDemandIds:[]},replay:{acknowledged:0},resumeMarkers:1,deniedRole:true,deniedStale:true,
   draft:{status:'DRAFT',authorized:false,components:[{specification:{scope:'Use Sales CRM accounts; exclude Finance billing entities.'}}]},
   after:{status:'available',analysis:{issues:[{status:'INVESTIGATING'}],collaboration:[{status:'ANSWERED'}],authorized:false}},sessionId:expect.any(String)
  })
  expect(proof.after.analysis.revision).toBeGreaterThan(proof.answered.analysis.revision)
  expect(Object.keys(proof.businessBefore.items[0]).sort()).toEqual(['demandId','projectId','question','requestId','subjectHash','subjectRevision','title'])
  expect(proof.answered.analysis.collaboration[0]).not.toHaveProperty('response')
  expect(proof.after.analysis.collaboration[0]).not.toHaveProperty('response')
  expect(JSON.stringify(proof.after)).not.toContain('Use Sales CRM accounts; exclude Finance billing entities.')
 }finally{await rm(dir,{recursive:true,force:true})}
},110000)

it.each(['active','revoked','managed'] as const)('N04 native committed business event resumes exact Agent (%s)',async(mode)=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-scoped-auto-'))
 try{
  const patch=join(dir,'scoped.patch.yml')
  await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-requirement-diagnostics',name:subjectPlugin},{id:'workbench-mock-llm',name:agentMock}]},{id:'fixture-root-agent',config:{provider:'workbench-mock',model:'workbench-mock',cwd:dir}}]))
  const {stdout,stderr}=await runLoaderSmoke({label:'workbench-scoped-auto-'+mode,tempDirPrefix:'workbench-scoped-auto-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,'scoped-agent-auto-'+mode],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_BP_AGENT:'1',WORKBENCH_SCOPED_COLLABORATION:'1',WORKBENCH_SCOPED_DB:join(dir,'requirements.db')}})
  expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
  const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_SCOPED_AUTO '))
  expect(line).toBeDefined()
  const proof=JSON.parse(line!.slice('WORKBENCH_SCOPED_AUTO '.length))
  expect(proof).toMatchObject({
   mode,answer:{requestId:'scoped-review',status:'ANSWERED',authorized:false},pendingAfter:0,resumeMarkers:1,
   before:{status:'available',items:[{requestId:'scoped-review'}]},after:{status:'available',items:[],hasMore:false},
   draft:{status:'DRAFT',authorized:false,components:[{specification:{scope:'Use Sales CRM accounts; exclude Finance billing entities.'}}]},
   sessionId:expect.any(String)
  })
  if(mode==='revoked')expect(proof.pendingWithoutGrant).toBe(1)
  if(mode==='managed')expect(proof).toMatchObject({browserDisconnected:true,managedPolicyChecked:true})
  expect(proof.calls).toEqual(['demand_load_state','intent_save_draft','issue_report','collaboration_request','demand_load_state','agreement_save_draft'])
 }finally{await rm(dir,{recursive:true,force:true})}
},110000)

it('N05 native managed cold restoration reauthorizes across processes and replays without duplicate analysis',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-cold-restore-'))
 try{
  const run=async(phase:'prepare'|'answer'|'restore'|'replay')=>{
   const patch=join(dir,phase+'.patch.yml')
   await writeFile(patch,JSON.stringify([
    {insert:[{id:'workbench-requirement-diagnostics',name:subjectPlugin},{id:'workbench-mock-llm',name:agentMock}]},
    phase==='prepare'?{id:'fixture-root-agent',config:{provider:'workbench-mock',model:'workbench-mock',cwd:dir}}:{id:'fixture-root-agent',disabled:true},
   ]))
   const {stdout,stderr}=await runLoaderSmoke({label:'workbench-cold-'+phase,cwd:dir,binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,'scoped-cold-'+phase],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{
    DSH_HOME:join(dir,'.dsh'),DSH_AGENTS_HOME:join(dir,'.agents'),DSH_TELEMETRY_DISABLED:'1',
    WORKBENCH_BP_AGENT:'1',WORKBENCH_SCOPED_COLLABORATION:'1',WORKBENCH_SCOPED_DB:join(dir,'requirements.db'),WORKBENCH_COLLAB_READY:join(dir,'ready.json'),
   }})
   expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
   const prefix=phase==='prepare'?'WORKBENCH_COLD_PREPARE ':phase==='answer'?'WORKBENCH_COLD_ANSWER ':'WORKBENCH_COLD_RESTORED '
   const line=stdout.split('\n').find(v=>v.startsWith(prefix))
   expect(line).toBeDefined()
   return JSON.parse(line!.slice(prefix.length))
  }
  const prepared=await run('prepare')
  expect(prepared).toMatchObject({sessionId:expect.any(String),pending:0})
  expect(await run('answer')).toMatchObject({answer:{status:'ANSWERED',authorized:false,requestId:'scoped-review'},pending:1,agents:0})
  const restored=await run('restore')
  expect(restored).toMatchObject({sessionId:prepared.sessionId,deniedBeforeLoad:true,deniedPublication:true,preflights:3,actualResumes:2,
   recovered:{status:'settled',acknowledged:1},pendingAfter:0,resumeMarkers:1,replaying:false,
   calls:['demand_load_state','intent_save_draft','issue_report','collaboration_request','demand_load_state','agreement_save_draft'],
   draft:{revision:1,status:'DRAFT',authorized:false,components:[{specification:{scope:'Use Sales CRM accounts; exclude Finance billing entities.'}}]},
  })
  const replay=await run('replay')
  expect(replay).toMatchObject({sessionId:prepared.sessionId,preflights:1,actualResumes:1,recovered:{status:'settled',acknowledged:0},pendingAfter:0,resumeMarkers:1,replaying:true,calls:restored.calls,draft:restored.draft})
 }finally{await rm(dir,{recursive:true,force:true})}
},400000)


it('N06 native professional Agent reads exact handoff and suggests only its formal focus',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-professional-agent-'))
 try{
  const patch=join(dir,'professional.patch.yml')
  await writeFile(patch,JSON.stringify([{insert:[{id:'workbench-requirement-diagnostics',name:subjectPlugin},{id:'workbench-mock-llm',name:agentMock}]},{id:'fixture-root-agent',config:{provider:'workbench-mock',model:'workbench-mock',cwd:dir}}]))
  const {stdout,stderr}=await runLoaderSmoke({label:'workbench-professional-agent',tempDirPrefix:'workbench-professional-run-',binScript:driver,libBinScript:driver,binArgs:[basePatch,patch,'professional-agent-review'],configPath:patch,tsconfigPath:tsconfig,mode:'src',sourceImport:'tsx/esm',processTimeoutMs:90000,env:{DSH_TELEMETRY_DISABLED:'1',WORKBENCH_PROFESSIONAL_AGENT:'1',WORKBENCH_SCOPED_DB:join(dir,'requirements.db')}})
  expect(stdout+'\n'+stderr).not.toMatch(/typert-loader[^\n]*(?:failed to register|AggregateError|failed:|ERR_MODULE_NOT_FOUND)/i)
  const line=stdout.split('\n').find(v=>v.startsWith('WORKBENCH_PROFESSIONAL_AGENT '))
  expect(line).toBeDefined()
  const proof=JSON.parse(line!.slice('WORKBENCH_PROFESSIONAL_AGENT '.length))
  expect(proof).toMatchObject({calls:['professional_context_read','professional_focus_suggest'],focus:{target:'input',obligationId:'order-lag-obligation',reference:{componentId:'order_metric',ownerRole:'DATA_DEVELOPER',authorized:false},authorized:false},delegated:true,auditLinked:true,persistedReview:true,platformBindingChecked:true,absentBefore:true,scopedCatalog:true,bpDenied:true,reassignmentDenied:true,withdrawn:true,unchanged:true,sessionId:expect.any(String)})
  expect(proof.usage.inputTokens).toBeGreaterThan(0)
 }finally{await rm(dir,{recursive:true,force:true})}
},110000)
