import {registerProfessionalWorkspace} from './native-registration.mjs';

// The caller owns the authenticated remote reader. No identity or authority
// is inferred from an asset address, and there is no synthetic default.
export function mountDataOSWorkspace(ctx,{Body,readAuthorized}={}){
 if(typeof readAuthorized!=='function')throw Error('MISSING_AUTHORIZED_READER');
 if(typeof Body!=='function')throw Error('MISSING_WORKSPACE_BODY');
 if(typeof ctx?.effect!=='function'||typeof ctx.resources?.register!=='function'||typeof ctx.sidebarRightTabs?.register!=='function'||typeof ctx.slots?.inject!=='function'||typeof ctx.slots?.register!=='function')throw Error('MISSING_NATIVE_SERVICES');
 registerProfessionalWorkspace(ctx,{readAuthorized,ProductBody:Body,ContractBody:Body});
}
