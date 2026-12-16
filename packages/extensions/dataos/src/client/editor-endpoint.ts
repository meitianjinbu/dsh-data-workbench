/** Deployment-provided dedicated HTTPS asset endpoint, never a document or model URL. */
export function editorEndpoint(raw:unknown,applicationOrigin:string):URL|undefined {
 if(typeof raw!=='string'||raw.length>2048)return undefined
 try{
  const url=new URL(raw)
  if(url.protocol!=='https:'||url.origin===applicationOrigin||url.username||url.password||url.search||url.hash)return undefined
  return url
 }catch{return undefined}
}
