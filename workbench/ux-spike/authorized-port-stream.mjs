import {readAuthorizedPortView} from './authorized-port-view.mjs';

// The Host supplies an already subscribed, lossless invalidation feed for
// this authenticated scope. A dead feed is not a renewable permission lease.
export async function* openAuthorizedPortStream({gateway,context,request,changes,signal}){
 const query=structuredClone(request);
 try{
  if(signal.aborted)return;
  const iterator=changes[Symbol.asyncIterator]();
  try{
   yield {status:'available',view:await readAuthorizedPortView(gateway,context,query,signal)};
   while(!signal.aborted){
    const next=await iterator.next();
    if(signal.aborted)return;
    if(next.done)break;
    yield {status:'available',view:await readAuthorizedPortView(gateway,context,query,signal)};
   }
  }finally{await iterator.return?.();}
 }catch(error){
  if(signal.aborted)return;
  // Do not return detailed Host errors or retain the last authorized value.
  if(!signal.aborted)yield {status:'unavailable'};
  return;
 }
 if(!signal.aborted)yield {status:'unavailable'};
}
