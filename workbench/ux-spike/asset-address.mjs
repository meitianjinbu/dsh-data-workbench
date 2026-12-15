// Experimental presentation address; authorization remains with the Host.
const segment=/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export function assetAddress(ref){
 const {tenant,domain,kind,id,version,contentHash}=ref;
 if(!['product','contract'].includes(kind)||![tenant,domain,id,version].every(x=>typeof x==='string'&&segment.test(x))||typeof contentHash!=='string'||!/^[0-9a-f]{64}$/.test(contentHash))throw Error('INVALID_ASSET_REF');
 return 'dsh-resource://dataos/asset/'+[tenant,domain,kind,id,version,contentHash].join('/');
}
export function parseAssetAddress(address){
 if(typeof address!=='string')return undefined;
 const m=/^dsh-resource:\/\/dataos\/asset\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(address);
 if(!m)return undefined;
 const [,tenant,domain,kind,id,version,contentHash]=m;
 const ref={tenant,domain,kind,id,version,contentHash};
 try{if(assetAddress(ref)===address)return ref}catch{return undefined}
 return undefined;
}
export function assetTabDefinition(kind){
 if(!['product','contract'].includes(kind))throw Error('INVALID_KIND');
 return {id:'dataos-spike/asset-'+kind,kind:'dataos-asset-'+kind,patterns:['dsh-resource://dataos/asset/**'],canOpen:address=>parseAssetAddress(address)?.kind===kind,title:address=>{
 const ref=parseAssetAddress(address);
 return ref?ref.id+' · '+ref.version:'Invalid asset';
 }};
}
