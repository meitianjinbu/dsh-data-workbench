import {createPortResourceProvider} from './port-resource-provider.mjs';
import {parsePortResourceAddress} from './port-resource-address.mjs';

export function registerPortWorkspace(ctx,{readAuthorized,Body}={}){
 if(typeof readAuthorized!=='function'||typeof Body!=='function')throw Error('MISSING_PORT_WORKSPACE_DEPENDENCY');
 const definition={
  id:'dataos-spike/published-port',
  kind:'dataos-published-port',
  patterns:['dsh-resource://dataos-port/**'],
  canOpen:address=>parsePortResourceAddress(address)!==undefined,
  title:address=>{const q=parsePortResourceAddress(address);return q?q.productRef.id+' / '+q.portId+' · '+q.productRef.version:'Invalid port'}
 };
 ctx.effect(()=>ctx.resources.register(createPortResourceProvider(readAuthorized)),'dataos: scoped port resource');
 ctx.effect(()=>ctx.sidebarRightTabs.register(definition),'dataos: published port tab');
 ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:definition.id},Body)),'dataos: published port body');
}
