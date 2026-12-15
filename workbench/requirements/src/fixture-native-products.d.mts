import type {AnalysisPrincipal} from './analysis.mjs'
import type {NativeRevisionRef} from './native-contracts.mjs'
export declare function seedFixtureNativeProducts(path:string):void
export declare function authorizeFixtureProductMetadata(input:{principal:AnalysisPrincipal;projectId:string;productRef:NativeRevisionRef;portId:string}):{decision:'DENY'}|{decision:'ALLOW';tenantId:string;actorId:string;projectId:string;productRef:NativeRevisionRef;portId:string}
