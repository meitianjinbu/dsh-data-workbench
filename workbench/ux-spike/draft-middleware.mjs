import {readFileSync} from 'node:fs';
import {parseAssetAddress} from './asset-address.mjs';
import {reviewDescriptionDraft} from './draft-service.mjs';
export function draftMiddleware(fixturePath){
 const fixture=JSON.parse(readFileSync(fixturePath,'utf8'));
 return (req,res,next)=>{
  if(req.url!=='/spike/review-description'||req.method!=='POST')return next();
  let body='',tooLarge=false;
  req.on('data',chunk=>{if(tooLarge)return;body+=chunk.toString();if(body.length>16384){tooLarge=true;body='';}});
  req.on('end',()=>{
   res.setHeader('Content-Type','application/json');
   res.setHeader('Cache-Control','no-store');
   try{
    if(tooLarge)throw Error('REQUEST_TOO_LARGE');
    const {address,objectIndex,fieldIndex,description}=JSON.parse(body);
    const ref=parseAssetAddress(address);
    if(!ref||!Object.hasOwn(fixture.contracts,address))throw Error('UNKNOWN_FIXTURE');
    const result=reviewDescriptionDraft({base:fixture.contracts[address],expectedHash:ref.contentHash,objectIndex,fieldIndex,description,scope:{tenant:ref.tenant,domain:ref.domain}});
    res.end(JSON.stringify(result));
   }catch{res.statusCode=400;res.end(JSON.stringify({error:'REVIEW_REJECTED'}));}
  });
 };
}
