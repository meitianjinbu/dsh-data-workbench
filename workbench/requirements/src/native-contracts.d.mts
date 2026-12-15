export interface NativeRevisionRef {kind:'DataProduct'|'DataContract';domainId:string;id:string;version:string;contentHash:string}
export interface DocumentRef {id:string;version:string;contentHash:string}
export interface NativeDelivery {version:1;componentId:string;componentRevision:number;productRef:DocumentRef;outputContractRefs:Array<DocumentRef & {portId:string}>}
export declare function nativeDocumentHash(value:unknown):string
export declare function validateNativeContracts(envelope:unknown,components:unknown,tenantId:string):unknown
export declare function deriveNativeDelivery(envelope:unknown,components:unknown,componentId:string,tenantId:string):NativeDelivery|null
export declare function resolveNativeDelivery(envelope:unknown,components:unknown,refs:unknown,tenantId:string):{product:unknown;contracts:unknown[]}
export declare function prepareNativeRevision(value:unknown,tenantId:string,domainId:string):{ref:NativeRevisionRef;document:unknown;status:'CANDIDATE';authorized:false}
