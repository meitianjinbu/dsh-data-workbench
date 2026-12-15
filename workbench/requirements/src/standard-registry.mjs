/** Host-owned, exact-version validator registry. A new version is additive.
 * Registration is code/configuration from the deployment, never a wire operation.
 * Unknown standards or versions cannot borrow validation from another version.
 */
export function createStandardRegistry(entries,compile){
 const families=new Map();
 const validators=new Map();
 for(const input of entries){
  const entry=Object.freeze({...input});
  if(typeof entry.family!=='string'||!entry.family||typeof entry.version!=='string'||!entry.version||
     !['2019','2020'].includes(entry.dialect)||typeof entry.schema!=='function')throw Error('INVALID_STANDARD_ENTRY');
  let versions=families.get(entry.family);
  if(!versions){versions=new Map();families.set(entry.family,versions);}
  if(versions.has(entry.version))throw Error('DUPLICATE_STANDARD_VERSION');
  versions.set(entry.version,entry);
 }
 return Object.freeze({
  validate(family,instance){
   const versions=families.get(family);
   if(!versions)return {valid:false,code:'UNKNOWN_SCHEMA',errors:[]};
   const entry=versions.get(instance?.apiVersion);
   if(!entry)return {valid:false,code:'UNSUPPORTED_SCHEMA_VERSION',errors:[]};
   let validate=validators.get(entry);
   if(!validate){validate=compile(entry);validators.set(entry,validate);}
   return validate(instance);
  },
  supported(){return [...families.values()].flatMap(versions=>[...versions.values()].map(({family,version,dialect})=>({family,version,dialect})));},
 });
}
