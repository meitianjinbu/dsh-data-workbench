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

/** One bounded host recovery pass, suitable for startup or a trusted wake signal.
 * Failed demands remain pending; one failure does not starve the rest of this batch.
 * The caller owns lifecycle, authentication, retry policy and cancellation.
 */
export function createResumeRecovery({gateway,deliver}){
 if(typeof gateway?.discoverPendingResumeDemands!=='function')throw Error('DISCOVERY_REQUIRED')
 const dispatch=createResumeDispatcher({gateway,deliver})
 return async function recover(context,{limit=20,signal}={}){
  signal?.throwIfAborted()
  const ids=await gateway.discoverPendingResumeDemands(context,{limit})
  let acknowledged=0
  const failedDemandIds=[]
  for(const id of ids){
   signal?.throwIfAborted()
   try{acknowledged+=(await dispatch(context,id,signal)).acknowledged}
   catch(error){signal?.throwIfAborted();failedDemandIds.push(id)}
  }
  return {discovered:ids.length,acknowledged,failedDemandIds}
 }
}
