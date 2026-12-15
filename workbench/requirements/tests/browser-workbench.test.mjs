import test from 'node:test'
import assert from 'node:assert/strict'
import {startBrowserWorkbench} from '../src/browser-workbench.mjs'
test('loopback workbench requires its bearer capability, rejects cross-origin and delegates authenticated operations',async()=>{
 const calls=[]
 const host=await startBrowserWorkbench({port:0,entry:{home:async()=>({role:'BUSINESS',sections:[],canSubmit:true}),perform:async(method,request)=>{calls.push({method,request});return {ok:true}},delivery:async()=>({})}})
 try{
 const base=host.url.split('#')[0],token=host.url.split('#')[1]
 const request=(body,headers={})=>fetch(base+'api',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token,...headers},body:JSON.stringify(body)})
 assert.equal((await fetch(base)).status,200)
 assert.equal((await request({action:'home'},{authorization:'Bearer invalid'})).status,403)
 assert.equal((await request({action:'home'},{origin:'https://evil.example'})).status,403)
 assert.equal((await request({action:'perform',method:'submit',request:{message:'Inventory'}})).status,200)
 assert.deepEqual(calls,[{method:'submit',request:{message:'Inventory'}}])
 assert.equal((await request({action:'unknown'})).status,400)
 assert.equal((await request({action:'perform',method:'notAllowed',request:{}})).status,400)
 }finally{await host.close()}
})
