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
 openContract(snapshot){
   const current=this.read();
   if(!current||!snapshot||current.caseId!==snapshot.caseId||current.revision!==snapshot.revision)return;
   if(!current.product.outputPorts.some(p=>!p.deprecated&&p.contractId===current.contract.id&&p.version===current.contract.version))return;
   csTab('schema');
 }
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
writeFileSync(join(dir,'index.html'),source.trimEnd().slice(0,-marker.length)+safeBridge+'</script><script type="module" src="./recovery-graph.mjs"></script></body></html>\n');
