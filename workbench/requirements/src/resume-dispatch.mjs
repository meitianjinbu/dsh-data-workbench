/** Host-owned delivery boundary. Receiver must durably deduplicate eventId.
 * No model-selected session or identity; no acknowledgement on receiver failure.
 */
export function createResumeDispatcher({gateway,deliver}){
 if(!gateway||typeof gateway.pendingResumeEvents!=='function'||typeof gateway.acknowledgeResume!=='function'||typeof deliver!=='function')throw Error('ADAPTER_REQUIRED')
 const active=new Set()
 return async function dispatch(context,demandId,signal){
  signal?.throwIfAborted()
  const events=await gateway.pendingResumeEvents(context,{demandId,limit:20})
  let acknowledged=0
  for(const event of events){
   signal?.throwIfAborted()
   if(active.has(event.eventId))continue
   active.add(event.eventId)
   try{
    // Recheck authorization and binding immediately before external delivery.
    const binding=await gateway.getDemandSession(context,{demandId})
    if(!binding||binding.sessionId!==event.sessionId)throw Error('SESSION_BINDING_CONFLICT')
    signal?.throwIfAborted()
    const result=await deliver(Object.freeze({...event}),{context,signal})
    if(result?.eventId!==event.eventId||result?.sessionId!==event.sessionId||result?.durable!==true)throw Error('RESUME_NOT_CONFIRMED')
    await gateway.acknowledgeResume(context,{demandId,eventId:event.eventId,sessionId:event.sessionId})
    acknowledged++
   }finally{active.delete(event.eventId)}
  }
  return {acknowledged}
 }
}
