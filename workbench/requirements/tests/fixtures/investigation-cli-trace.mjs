// Offline adapter for the shipped headless CLI --json event stream.
import {createHash} from 'node:crypto'
export function collectCliTrace(stdout){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>16*1024*1024)throw Error('INVALID_TRACE_SIZE')
 const events=stdout.trim().split('\n').map(line=>JSON.parse(line))
 const first=events[0],final=events.at(-1)
 if(first?.type!=='session'||typeof first.sessionId!=='string'||!first.sessionId||final?.type!=='final'||final.sessionId!==first.sessionId||final.reason?.kind!=='completed'||events.some(e=>e.type==='error'||(e.sessionId!=null&&e.sessionId!==first.sessionId)))throw Error('INCOMPLETE_OR_MIXED_TRACE')
 const toolTrace=events.filter(e=>e.type==='tool_call'||e.type==='tool_result')
 if(!toolTrace.length||toolTrace.some(e=>e.type==='tool_result'&&e.error))throw Error('MISSING_OR_FAILED_TOOL_TRACE')
 return {sessionId:first.sessionId,traceHash:createHash('sha256').update(stdout).digest('hex'),toolTrace,finalOutput:final.text,classification:'CLI_TRACE_ONLY',inputTokens:null,outputTokens:null,elapsedMs:null}
}
