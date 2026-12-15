import {readFileSync} from 'node:fs';
import Ajv2019 from 'ajv/dist/2019.js';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import {createStandardRegistry} from './standard-registry.mjs';

const load=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
// Strict instance validation, no coercion, default insertion or removal of fields.
// Vendor schemas use composed subschemas; strictTypes/strictRequired are authoring lint, not instance rules.
const options={strictSchema:true,strictTypes:false,strictRequired:false,allowUnionTypes:true,allErrors:true,ownProperties:true,validateFormats:true,useDefaults:false,coerceTypes:false,removeAdditional:false};
const configured=Class=>{const ajv=new Class(options);addFormats(ajv);return ajv;};
const standards=createStandardRegistry([
 {family:'ODCS',version:'v3.2.0',dialect:'2019',schema:()=>load('../standards/odcs/3.2.0/schema.json')},
 {family:'ODPS',version:'v1.1.0',dialect:'2019',schema:()=>load('../standards/odps/1.1.0/schema.json')},
],entry=>{
 const validate=configured(entry.dialect==='2019'?Ajv2019:Ajv2020).compile(entry.schema());
 return instance=>result(validate,instance);
});
let v11;
const error=code=>({valid:false,code,errors:[]});
function result(validate,instance){
 if(validate(instance))return {valid:true,errors:[]};
 return {valid:false,code:'INVALID_SCHEMA_INSTANCE',errors:(validate.errors??[]).map(({instancePath,schemaPath,keyword})=>({instancePath,schemaPath,keyword}))};
}
export function validateStandardInstance(kind,instance){return standards.validate(kind,instance);}
export function supportedStandardVersions(){return standards.supported();}
export function validateV11Instance(kind,instance){
 if(!v11){
  const schema=load('../standards/v11/schema.json');
  const ajv=configured(Ajv2020);
  ajv.addSchema(schema);
  v11={ajv,id:schema.$id,defs:schema.$defs};
 }
 if(!Object.hasOwn(v11.defs,kind))return error('UNKNOWN_SCHEMA');
 const validate=v11.ajv.getSchema(v11.id+'#/$defs/'+kind);
 if(!validate)throw Error('SCHEMA_VALIDATOR_UNAVAILABLE');
 return result(validate,instance);
}
