/** Native DSH receiver. Host owns resumed handles and must supply trusted
 * setup and a configured durable session backend. No model-controlled identity.
 */
export function createNativeResumeReceiver({agents,sessions,resumeOptions,retainHandle}){
 if(!agents||!sessions||typeof resumeOptions!=='function'||typeof retainHandle!=='function')throw Error('NATIVE_ADAPTER_REQUIRED')
 const active=new Set()
 return async function receive(event,{context,signal,expectedAgent}={}){
  const {eventId,sessionId,demandId}=event
  if(![eventId,sessionId,demandId].every(v=>typeof v==='string'&&v.length>0))throw Error('INVALID_RESUME_EVENT')
  if(active.has(sessionId))throw Error('SESSION_BUSY')
  active.add(sessionId)
  try{
   signal?.throwIfAborted()
   let agent=agents.get(sessionId)
   if(expectedAgent&&agent!==expectedAgent)throw Error('AGENT_BINDING_CONFLICT')
   if(!agent){
    const options=await resumeOptions(context,event)
    const handle=await agents.resume({...options,resumeSessionId:sessionId,signal})
    try{retainHandle(handle)}catch(error){await handle.dispose();throw error}
    agent=handle.agent
   }
   if(agent.id!==sessionId||agent.session.id!==sessionId)throw Error('SESSION_BINDING_CONFLICT')
   // Stable source marker, not business answer content. Pending or admitted
   // messages count; canceled historical insertions alone do not.
   const marker='workbench-resume:'+eventId
   const matches=m=>m?.id===marker
   const admitted=()=>agent.session.snapshotEvents().some(e=>e.type==='user/message'&&matches(e.data))
   const pending=()=>[...agent.inbox.nextTurn,...agent.inbox.nextStep].some(matches)
   // The driver may have claimed an inbox message but not yet admitted it.
   // Serialize against whole-agent activity before checking or retrying.
   await agent.whenIdle()
   signal?.throwIfAborted()
   if(expectedAgent&&agents.get(sessionId)!==expectedAgent)throw Error('AGENT_BINDING_CONFLICT')
   if(!admitted()&&!pending())agent.followup({id:marker,role:'user',source:{kind:marker},content:[{type:'text',text:'A collaboration response is available. Read the latest authorized demand state before continuing.'}]})
   await agent.whenIdle()
   signal?.throwIfAborted()
   if(expectedAgent&&agents.get(sessionId)!==expectedAgent)throw Error('AGENT_BINDING_CONFLICT')
   if(await sessions.flush(agent.session)!==true)throw Error('SESSION_DURABILITY_UNAVAILABLE')
   signal?.throwIfAborted()
   if(expectedAgent&&agents.get(sessionId)!==expectedAgent)throw Error('AGENT_BINDING_CONFLICT')
   if(!admitted()&&!pending())throw Error('RESUME_NOT_CONFIRMED')
   return {eventId,sessionId,durable:true}
  }finally{active.delete(sessionId)}
 }
}
