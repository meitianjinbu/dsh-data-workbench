const segment=/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const hash=/^[0-9a-f]{64}$/;
const prefix='dsh-resource://dataos-port/';
export function portResourceAddress(query){
 const {demandId,productRef:p,portId,releaseHash}=query;
 if(p?.kind!=='DataProduct'||![demandId,p.domainId,p.id,p.version,portId].every(v=>typeof v==='string'&&segment.test(v))||
    typeof p.contentHash!=='string'||!hash.test(p.contentHash)||typeof releaseHash!=='string'||!hash.test(releaseHash))throw Error('INVALID_PORT_REF');
 return prefix+[demandId,p.domainId,p.id,p.version,p.contentHash,portId,releaseHash].join('/');
}
export function parsePortResourceAddress(address){
 if(typeof address!=='string'||!address.startsWith(prefix))return undefined;
 const parts=address.slice(prefix.length).split('/');
 if(parts.length!==7)return undefined;
 const [demandId,domainId,id,version,contentHash,portId,releaseHash]=parts;
 const query={demandId,productRef:{kind:'DataProduct',domainId,id,version,contentHash},portId,releaseHash};
 try{if(portResourceAddress(query)===address)return query;}catch(error){if(!(error instanceof Error)||error.message!=='INVALID_PORT_REF')throw error;}
 return undefined;
}
