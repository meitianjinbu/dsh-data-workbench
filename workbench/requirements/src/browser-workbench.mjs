import {createServer} from 'node:http'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {readFile} from 'node:fs/promises'
const allowed=new Set(['submit','getDemand','loadDemandState','advanceDemand','getCollaboration','answerCollaboration','getNativeProposal','reviewNativeProposal','approveNativeProposal','getAgreementDraft','getAgreementBaseline','prepareAgreementBaseline','baselineAgreement','listIssueDrafts','listIssueEvidence','prepareIssueDecision','recordIssueReview','prepareReviewedResolution','resolveReviewedIssue','readDemandOriginal','readDemandSourceFragment','prepareHandoffComponent','handoffComponent','prepareRehandoffComponent','rehandoffComponent','recordConsumptionVerification','invalidateComponents','prepareFulfillment','fulfillDemand','getFulfillment'])
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const MAX_BODY=12*1024*1024
const match=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
/** Opt-in, single-role loopback host. Not a production web server or identity
 * provider. The browser never chooses principal, tenant or project. */
export async function startBrowserWorkbench({entry,port=0}={}){
 if(!entry||typeof entry.home!=='function'||typeof entry.perform!=='function'||typeof entry.delivery!=='function'||!Number.isSafeInteger(port)||port<0||port>65535)throw Error('INVALID_BROWSER_WORKBENCH')
 const token=randomBytes(32).toString('hex')
 const assets=await Promise.all(['workbench.html','workbench.js','workbench.css'].map(name=>readFile(new URL('./browser/'+name,import.meta.url))))
 let origin
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))}
  if(!origin||req.headers.host!==new URL(origin).host||req.headers.origin&&req.headers.origin!==origin)return send(403,{error:'FORBIDDEN'})
  const routes={'/':[0,'text/html'],'/workbench.js':[1,'text/javascript'],'/workbench.css':[2,'text/css']}
  if(req.method==='GET'&&Object.hasOwn(routes,req.url)){
   const [i,type]=routes[req.url];res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});return res.end(assets[i])
  }
  if(req.method!=='POST'||req.url!=='/api')return send(404,{error:'NOT_FOUND'})
  if(!match(req.headers.authorization,'Bearer '+token))return send(403,{error:'FORBIDDEN'})
  if(req.headers['content-type']!=='application/json')return send(415,{error:'INVALID_CONTENT_TYPE'})
  try{
   const chunks=[];let size=0
   for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY){send(413,{error:'INPUT_TOO_LARGE'});return}chunks.push(chunk)}
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8'))
   if(!obj(body))return send(400,{error:'INVALID_INPUT'})
   let result
   if(body.action==='home')result=await entry.home(body.request??{})
   else if(body.action==='delivery')result=await entry.delivery(body.request)
   else if(body.action==='perform'&&allowed.has(body.method)&&obj(body.request))result=await entry.perform(body.method,body.request)
   else return send(400,{error:'INVALID_INPUT'})
   return send(200,{result})
  }catch(error){return send(400,{error:typeof error?.code==='string'?error.code:'OPERATION_FAILED'})}
 })
 server.requestTimeout=30000
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)})
 origin='http://127.0.0.1:'+server.address().port
 return Object.freeze({url:origin+'/#'+token,close:()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))})
}
