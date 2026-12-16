/** Platform launch is a user-confirmed presentation intent, not an MCP action.
 * Do not derive a URL from an untrusted document or append project identifiers. */
export function platformUrl(raw:string,applicationOrigin?:string):string|undefined {
  const text=raw.trim()
  if(!/^https:\/\//i.test(text) || text.length>4096)return undefined
  try{
    const url=new URL(text)
    if(url.protocol!=='https:' || url.username || url.password || url.origin===applicationOrigin)return undefined
    return url.href
  }catch{return undefined}
}
