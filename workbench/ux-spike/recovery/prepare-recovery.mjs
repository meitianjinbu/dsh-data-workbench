import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
// Keep the archived UX prototype unchanged; inject only the product-view adapter
// in the Vite entry, never in the downloadable standalone HTML.
const dir=process.argv[2];
const source=readFileSync(join(dir,'experience-recovery.html'),'utf8');
const marker='</script></body></html>';
if(!source.trimEnd().endsWith(marker))throw Error('RECOVERY_ENTRY_CHANGED');
const bridge=`
window.dataosRecoveryGraph={
 read(){
   if(s.page!=='contractStudio'||csView!=='product'||recovery.project!==fx.id)return null;
   const c=cs();
   return structuredClone({caseId:fx.id,revision:c.revision,product:c.product,contract:c.contract});
 },
 openContract(snapshot,portIndex){
   const current=this.read();
   if(!current||!snapshot||JSON.stringify(current)!==JSON.stringify(snapshot))return false;
   const ports=current.product.outputPorts||[];
   const bound=p=>!!p&&!p.deprecated&&p.contractId===current.contract.id&&p.version===current.contract.version;
   if(portIndex===null? !ports.some(bound):!Number.isInteger(portIndex)||!bound(ports[portIndex]))return false;
   csTab('schema');return true;
 }
};

const recoveryReviewOriginal=csReview;
let recoveryValidationRequest=0;
function recoveryCandidateSnapshot(){
 const c=cs();
 return {caseId:fx.id,revision:c.revision,product:c.product,contract:c.contract};
}
function recoveryEvidenceCurrent(e){
 return !!e&&e.snapshot===JSON.stringify(recoveryCandidateSnapshot());
}
csValidate=async function(){
 if(!csCanEdit())return notify('仅 BP 可校验未冻结候选');
 const request=++recoveryValidationRequest;
 const snapshot=JSON.stringify(recoveryCandidateSnapshot());
 csCheck=null;
 const c=cs();
 c.reviewed=null;
 csMessage='正在执行原生标准与夹具规则校验…';
 render();
 try{
   const response=await fetch('/spike/recovery-validation',{method:'POST',headers:{'Content-Type':'application/json'},body:snapshot});
   if(!response.ok)throw Error('VALIDATION_UNAVAILABLE');
   const e=await response.json();
   if(request!==recoveryValidationRequest||!recoveryEvidenceCurrent({snapshot})||!csCanEdit())return;
   if(e.fixture!==true||e.authorized!==false||e.caseId!==fx.id||e.revision!==cs().revision)throw Error('INVALID_RESPONSE');
   csCheck={id:fx.id,revision:cs().revision,ok:e.ok===true&&e.odps?.valid===true&&e.odcs?.valid===true&&e.references===true&&e.semantic===true,snapshot,native:e};
   csMessage='ODPS '+(e.odps.valid?'PASS':'FAIL')+' · ODCS '+(e.odcs.valid?'PASS':'FAIL')+' · 引用 '+(e.references?'PASS':'FAIL')+' · 业务夹具 '+(e.semantic?'PASS':'FAIL')+' · 不代表授权';
   csLog(csMessage);
 }catch{
   if(request!==recoveryValidationRequest||!recoveryEvidenceCurrent({snapshot}))return;
   csCheck=null;csMessage='校验服务不可用，候选保留；请重试。';
 }
 render();
};
csReview=function(){
 if(!csCheck?.ok||!recoveryEvidenceCurrent(csCheck))return notify('先通过当前候选的原生与夹具校验');
 recoveryReviewOriginal();
};
const recoveryStudioOriginal=views.contractStudio;
views.contractStudio=function(){
 const html=recoveryStudioOriginal().replace('夹具，非真实标准校验','原生结构校验 · 模拟业务').replace('仅夹具规则检查，不是官方 Schema 校验','原生 Schema 与独立业务夹具分别检查');
 if(csView!=='validate'&&csView!=='validation'&&csView!=='check')return html;
 const e=csCheck?.native;
 const evidence=e&&recoveryEvidenceCurrent(csCheck)
   ? [['ODPS 原生结构',e.odps.valid],['ODCS 原生结构',e.odcs.valid],['声明引用',e.references],['业务规则（夹具）',e.semantic]]
       .map(([label,pass])=>'<div class="cs-inline"><strong>'+label+'</strong>'+tag(pass?'PASS':'FAIL')+'</div>').join('')
   : '<div class="cs-detail" role="status">'+esc(csMessage||'当前候选尚无校验证据')+'</div>';
 return html.replace('</main>','<section class="cs-detail" aria-label="原生校验证据">'+evidence+'<small>仅候选校验，不代表正式授权或消费验收。</small></section></main>');
};

const recoveryRenderWithComponents=render;
render=function(){
 window.dispatchEvent(new Event('dataos:before-render'));
 recoveryRenderWithComponents();
 window.dispatchEvent(new Event('dataos:render'));
};
`;
// Bridge method is invoked as a callback: don't depend on a dynamic this.
const safeBridge=bridge.replace('const current=this.read();','const current=window.dataosRecoveryGraph.read();');
const roleExperience=readFileSync(join(dir,'g2-role-experience.js'),'utf8');
writeFileSync(join(dir,'index.html'),source.trimEnd().slice(0,-marker.length)+safeBridge+'\n'+roleExperience+'</script><script type="module" src="./recovery-graph.mjs"></script></body></html>\n');
