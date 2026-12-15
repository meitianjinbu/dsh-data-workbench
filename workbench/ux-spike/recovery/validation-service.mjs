import {validateStandardInstance} from '../../requirements/src/standard-validation.mjs';
import {nativeDocumentHash} from '../../requirements/src/native-contracts.mjs';

// Isolated fixture validation only. These independent expectations do not come
// from the browser. This endpoint does not grant authority or persist assets.
const cases=Object.freeze({
 A01:{port:'customer-risk',key:'customer_id',field:'risk_score',type:'number',rule:'客户粒度风险评分，范围 0–1'},
 A02:{port:'order-alert',key:'window_id',field:'order_count',type:'integer',rule:'事件时间窗口订单数，迟到事件单独核对'},
 A03:{port:'masked-customer',key:'customer_id',field:'risk_level',type:'string',rule:'合作方仅可见脱敏风险等级，不提供联系方式'}
});
export function validateRecoveryCandidate({caseId,revision,product,contract}){
 if(!Object.hasOwn(cases,caseId)||!Number.isSafeInteger(revision)||revision<1||!product||!contract)throw Error('INVALID_FIXTURE_REQUEST');
 const f=cases[caseId];
 const odps=validateStandardInstance('ODPS',product);
 const odcs=validateStandardInstance('ODCS',contract);
 const port=product.outputPorts?.[0];
 const references=odps.valid&&odcs.valid&&product.kind==='DataProduct'&&contract.kind==='DataContract'&&product.id==='product-'+caseId&&contract.id==='contract-'+caseId&&product.outputPorts?.length===1&&port?.id===f.port&&port.deprecated!==true&&port.contractId===contract.id&&port.version===contract.version;
 const obj=contract.schema?.[0],fields=obj?.properties;
 const semantic=odcs.valid&&obj?.name===f.port&&fields?.length===2&&fields[0]?.name===f.key&&fields[0]?.logicalType==='string'&&fields[1]?.name===f.field&&fields[1]?.logicalType===f.type&&fields[1]?.description===f.rule;
 return {caseId,revision,fixture:true,authorized:false,odps,odcs,references:!!references,semantic:!!semantic,ok:!!(odps.valid&&odcs.valid&&references&&semantic),hashes:{product:nativeDocumentHash(product),contract:nativeDocumentHash(contract)}};
}
export function recoveryValidationMiddleware(req,res,next){
 if(req.url!=='/spike/recovery-validation'||req.method!=='POST')return next();
 let chunks=[],length=0,tooLarge=false;
 req.on('data',chunk=>{length+=chunk.length;if(length>65536){tooLarge=true;chunks=[];}else if(!tooLarge)chunks.push(chunk);});
 req.on('end',()=>{
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  try{if(tooLarge)throw Error('TOO_LARGE');res.end(JSON.stringify(validateRecoveryCandidate(JSON.parse(Buffer.concat(chunks).toString('utf8')))));}
  catch{res.statusCode=400;res.end(JSON.stringify({error:'VALIDATION_REJECTED',authorized:false}));}
 });
}
