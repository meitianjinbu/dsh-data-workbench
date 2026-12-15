/** Opt-in local host lifecycle adapter. SQLite outbox is the durable queue.
 * No external scheduler, no extra event store and no concurrent poll passes.
 * Failed events remain pending for the next pass; authorization is unchanged. */
const defaultSchedule=(fn,ms)=>{
 const handle=setTimeout(()=>{void fn()},ms)
 handle.unref?.()
 return ()=>clearTimeout(handle)
}
export function createResumeWatch({wake,intervalMs=2000,onError=()=>{},schedule=defaultSchedule}={}){
 if(typeof wake!=='function'||typeof onError!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(intervalMs)||intervalMs<1000||intervalMs>60000)throw Error('INVALID_RESUME_WATCH')
 let stopped=false,started=false,active,cancel
 function tick(){
  if(stopped)return Promise.resolve()
  if(active)return active
  cancel=undefined
  active=Promise.resolve().then(()=>wake()).catch(error=>{
   try{onError(error)}catch{}
  }).finally(()=>{
   active=undefined
   if(!stopped)cancel=schedule(tick,intervalMs)
  })
  return active
 }
 return Object.freeze({
  start(){if(stopped)throw Error('RESUME_WATCH_CLOSED');if(started)return active??Promise.resolve();started=true;return tick()},
  async close(){stopped=true;cancel?.();cancel=undefined;await active}
 })
}
