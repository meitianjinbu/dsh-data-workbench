// Independently authored acceptance fixtures. No browser expected values,
// no external platform access, no production authority. Execute actual SQL
// on in-memory SQLite to expose wrong grain, boundary and access predicates.
import {DatabaseSync} from 'node:sqlite';
const scenarios=Object.freeze({
 A01:{
  ddl:'CREATE TABLE contracts(customer TEXT NOT NULL, renewed INTEGER NOT NULL);',
  rows:[['C001',1],['C001',0],['C002',0],['C003',1],['C003',1]],
  insert:'INSERT INTO contracts VALUES (?,?)',
  columns:['customer','renewed'],
  expected:[{customer:'C001',renewed:0},{customer:'C002',renewed:0},{customer:'C003',renewed:1}],
  candidates:{incorrect:'SELECT customer, MAX(renewed) AS renewed FROM contracts GROUP BY customer ORDER BY customer',correct:'SELECT customer, MIN(renewed) AS renewed FROM contracts GROUP BY customer ORDER BY customer'},
  scope:'夹具约定：客户全部合同续约才算续约；不是通用企业口径'
 },
 A02:{
  ddl:'CREATE TABLE events(id TEXT NOT NULL,event_minute INTEGER NOT NULL,arrival_minute INTEGER NOT NULL);',
  rows:[['A',0,0],['B',4,7],['C',5,5],['A',0,1],['D',-1,0]],
  insert:'INSERT INTO events VALUES (?,?,?)',
  columns:['order_count'],
  expected:[{order_count:2}],
  candidates:{incorrect:'SELECT COUNT(*) AS order_count FROM events WHERE arrival_minute>=0 AND arrival_minute<5',correct:'SELECT COUNT(DISTINCT id) AS order_count FROM events WHERE event_minute>=0 AND event_minute<5'},
  scope:'夹具窗口 [0,5)；迟到事件、重复事件、边界；SQLite 并非 Flink/MaxCompute'
 },
 A03:{
  ddl:'CREATE TABLE customer(id TEXT NOT NULL,risk_level TEXT NOT NULL,contact TEXT NOT NULL,partner TEXT NOT NULL,active INTEGER NOT NULL);',
  rows:[['C001','high','fixture-contact-1','P1',1],['C002','low','fixture-contact-2','P2',1],['C003','medium','fixture-contact-3','P1',0]],
  insert:'INSERT INTO customer VALUES (?,?,?,?,?)',
  columns:['id','risk_level'],
  expected:[{id:'C001',risk_level:'high'}],
  candidates:{incorrect:"SELECT id,risk_level,contact FROM customer WHERE partner='P1' ORDER BY id",correct:"SELECT id,risk_level FROM customer WHERE partner='P1' AND active=1 ORDER BY id"},
  scope:'夹具合作方 P1，仅有效授权范围和脱敏字段；不代表真实权限网关'
 }
});
export function verifyAcceptanceFixture(caseId,candidate){
 if(!Object.hasOwn(scenarios,caseId)||!['incorrect','correct'].includes(candidate))throw Error('UNKNOWN_ACCEPTANCE_FIXTURE');
 const s=scenarios[caseId],db=new DatabaseSync(':memory:');
 try{
  db.exec(s.ddl);
  const insert=db.prepare(s.insert);for(const row of s.rows)insert.run(...row);
  // Query chosen from fixed allowlisted fixture implementations, never caller SQL.
  const stmt=db.prepare(s.candidates[candidate]);
  const columns=stmt.columns().map(c=>c.name);
  const actual=stmt.all().map(row=>({...row}));
  const columnsMatch=JSON.stringify(columns)===JSON.stringify(s.columns);
  const rowsMatch=columnsMatch&&JSON.stringify(actual)===JSON.stringify(s.expected);
  // Never expose unexpected values such as the mock contact column.
  return {caseId,candidate,fixture:true,authorized:false,engine:'SQLite',scope:s.scope,expectedColumns:[...s.columns],actualColumns:columns,expectedRows:s.expected.length,actualRows:actual.length,columnsMatch,rowsMatch,pass:columnsMatch&&rowsMatch};
 }finally{db.close()}
}

export function recoveryAcceptanceMiddleware(req,res,next){
 if(req.url!=='/spike/recovery-acceptance'||req.method!=='POST')return next();
 let chunks=[],length=0,tooLarge=false;
 req.on('data',chunk=>{length+=chunk.length;if(length>65536){tooLarge=true;chunks=[];}else if(!tooLarge)chunks.push(chunk);});
 req.on('end',()=>{
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  try{
   if(tooLarge)throw Error('TOO_LARGE');
   const r=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(!r||typeof r.binding!=='string'||!r.binding||r.binding.length>60000||!Number.isSafeInteger(r.attempt)||r.attempt<1)throw Error('INVALID_REQUEST');
   res.end(JSON.stringify({...verifyAcceptanceFixture(r.caseId,r.candidate),binding:r.binding,attempt:r.attempt}));
  }catch{res.statusCode=400;res.end(JSON.stringify({error:'ACCEPTANCE_REJECTED',authorized:false}));}
 });
}
