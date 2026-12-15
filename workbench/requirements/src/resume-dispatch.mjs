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

/** Per authenticated host scope. Coalesce wake signals without losing a wake
 * received during an active pass. No timer or independent execution engine.
 * Host must call wake on startup and after committed business events.
 */
export function createResumeWakeController({recover,context,limit=20}){
 if(typeof recover!=='function')throw Error('RECOVERY_REQUIRED')
 const controller=new AbortController()
 let active,requested=false
 function wake(){
  if(controller.signal.aborted)return Promise.reject(controller.signal.reason)
  requested=true
  if(!active){
   active=Promise.resolve().then(async()=>{
    let result
    while(requested&&!controller.signal.aborted){
     requested=false
     result=await recover(context,{limit,signal:controller.signal})
    }
    return result
   }).finally(()=>{active=undefined})
  }
  return active
 }
 async function close(){
  requested=false
  controller.abort()
  try{await active}catch(error){if(error!==controller.signal.reason)throw error}
 }
 return {wake,close}
}

/** Trusted host composition for one BP scope. Answer commits independently
 * of delivery. Startup and post-commit wake share the same controller.
 */
export function createCollaborationResumeHost({gateway,deliver,bpContext,limit=20}){
 const controller=createResumeWakeController({recover:createResumeRecovery({gateway,deliver}),context:bpContext,limit})
 return {
  start:controller.wake,
  close:controller.close,
  async answer(context,request){
   const answer=await gateway.answerCollaboration(context,request)
   try{return {answer,recovery:await controller.wake()}}
   catch{return {answer,recovery:null,recoveryPending:true}}
  }
 }
}

/** Durable demand binding is necessary but not sufficient for adopting a DSH
 * session. Host ownership policy must authorize the actual persisted session. */
export function createBoundResumeDelivery({gateway,receive,authorizePersisted}){
 if(typeof gateway?.getDemandSession!=='function'||typeof receive!=='function'||typeof authorizePersisted!=='function')throw Error('ADAPTER_REQUIRED')
 return async(event,{context,signal}={})=>{
  signal?.throwIfAborted()
  const binding=await gateway.getDemandSession(context,{demandId:event.demandId})
  if(!binding||binding.demandId!==event.demandId||binding.sessionId!==event.sessionId)throw Error('SESSION_BINDING_CONFLICT')
  if(await authorizePersisted({binding:structuredClone(binding),event:structuredClone(event),context,signal})!==true)throw Error('SESSION_NOT_OWNED')
  signal?.throwIfAborted()
  return receive(event,{context,signal})
 }
}
