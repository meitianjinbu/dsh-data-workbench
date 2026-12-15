// Experimental client identity only. Never use an address as authorization.
const kinds = new Set(['product','contract']);
const segment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export function resourceAddress({tenant,project,kind,id,version}) {
  if (!kinds.has(kind) || ![tenant,project,id,version].every(x=>typeof x==='string'&&segment.test(x))) throw new Error('INVALID_RESOURCE_ID');
  return 'dsh-resource://dataos/'+[tenant,project,kind,id,version].join('/');
}
export function parseResourceAddress(address) {
  if(typeof address!=='string') return undefined;
  const m=/^dsh-resource:\/\/dataos\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(address);
  if(!m) return undefined;
  const [,tenant,project,kind,id,version]=m;
  const ref={tenant,project,kind,id,version};
  try { if(resourceAddress(ref)===address) return ref; } catch { return undefined; }
  return undefined;
}
export function professionalTabDefinition(kind) {
  if(!kinds.has(kind)) throw new Error('INVALID_RESOURCE_KIND');
  return {id:'dataos-spike/'+kind,kind:'dataos-'+kind,patterns:['dsh-resource://dataos/**'],canOpen:address=>parseResourceAddress(address)?.kind===kind,title:address=>{
    const ref=parseResourceAddress(address);
    return ref ? ref.id+' · '+ref.version : 'Invalid resource';
  }};
}
