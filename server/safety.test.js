import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import {reportDetails,evidenceImage} from './safety.js';
dotenv.config();
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1kAAAAASUVORK5CYII=';
test('report validation rejects invalid types, missing cargo, executable evidence and oversized images',()=>{
 const body={kind:'Cargo damage',severity:'High',location:'Warehouse',description:'Torn packaging',cargoAffected:'2 cartons'};
 assert.equal(reportDetails({...body,evidence:[png]}).evidence[0].mime,'image/png');
 for(const change of [{kind:'Other'},{severity:'Urgent'},{cargoAffected:''},{description:' '},{evidence:[png,png,png]},{evidence:['data:image/svg+xml;base64,PHN2Zz4=']}]) assert.throws(()=>reportDetails({...body,...change}),{status:400});
 assert.throws(()=>evidenceImage('data:image/png;base64,'+Buffer.alloc(256*1024).toString('base64')),{status:400});
 assert.throws(()=>evidenceImage('data:image/png;base64,PHNjcmlwdD4='),{status:400});
});
test('availability, alerts, reporting, evidence authorization and retained history',{timeout:30000},async()=>{
 const database='kargalink_safety_test_'+process.pid;
 assert.match(database,/^kargalink_safety_test_\d+$/);
 const db=await mysql.createConnection({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',multipleStatements:true,dateStrings:true});
 let child;
 try{
  await db.query((await readFile(new URL('./schema.sql',import.meta.url),'utf8')).replaceAll('kargalink',database));
  await db.query(await readFile(new URL('./fixtures/drivers.sql',import.meta.url),'utf8'));
  const migration=await readFile(new URL('./safety-migration.sql',import.meta.url),'utf8');
  await db.query(migration);await db.query(migration);
  const cookies={};
  for(const [key,role] of [['driver','driver'],['other','driver'],['office','office_staff']]){
   const [u]=await db.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',[key,key+'@example.test','unused',role]);
   const token=crypto.randomBytes(32).toString('hex');cookies[key]='kargalink_session='+token;
   await db.query('INSERT INTO user_sessions (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 1 DAY))',[u.insertId,crypto.createHash('sha256').update(token).digest('hex')]);
   if(role==='driver'){
    const id=key==='driver'?1:2;
    await db.query("UPDATE drivers SET user_id=?,vehicle_type='Truck',vehicle_model='Test truck',vehicle_plate=? WHERE id=?",[u.insertId,'TEST-'+id,id]);
    await db.query("INSERT INTO driver_selfies (driver_id,mime,image) VALUES (?,'image/png',?)",[id,Buffer.from('test')]);
   }
  }
  const create=async(code,status,driver,deadline)=>{
   const [r]=await db.query(`INSERT INTO trips (code,pickup,destination,cargo,deadline,status,driver_id,created_at) VALUES (?,'A','B','Cargo',${deadline},?,?,DATE_SUB(NOW(),INTERVAL 2 HOUR))`,[code,status,driver]);return r.insertId;
  };
  const overdue=await create('TRIP910001','Assigned',1,'DATE_SUB(NOW(),INTERVAL 1 MINUTE)');
  const atRisk=await create('TRIP910002','Queued',null,'DATE_ADD(NOW(),INTERVAL 30 MINUTE)');
  const queued=await create('TRIP910003','Queued',null,'DATE_ADD(NOW(),INTERVAL 2 DAY)');
  const delivered=await create('TRIP910004','Delivery reported',2,'DATE_SUB(NOW(),INTERVAL 1 DAY)');
  const recent=await create('TRIP910005','Assigned',3,'DATE_ADD(NOW(),INTERVAL 2 DAY)');
  const delayed=await create('TRIP910006','Delayed',4,'DATE_ADD(NOW(),INTERVAL 2 DAY)');
  await db.query("INSERT INTO trip_history (trip_id,event,source) VALUES (?,'Assigned to driver','Dispatch')",[recent]);
  await db.query("INSERT INTO trip_history (trip_id,event,source,created_at) VALUES (?,'Assigned to driver','Dispatch',DATE_SUB(NOW(),INTERVAL 16 MINUTE))",[overdue]);
  await db.query("INSERT INTO sms_messages (driver_id,direction,body,status,external_id,phone) VALUES (1,'Incoming','Hello','Received','in:test:1','+639175550101'),(2,'Incoming','App','In-app','chat:test','')");
  child=spawn(process.execPath,['server/index.js'],{env:{...process.env,DB_NAME:database,PORT:'3100',ADMIN_EMAIL:'safety@example.test',ADMIN_PASSWORD:'SafetyTest123!',SMS_GATEWAY_URL:'',SMS_GATEWAY_USER:'',SMS_GATEWAY_PASSWORD:''},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),10000);child.stdout.on('data',chunk=>{if(String(chunk).includes('API running')){clearTimeout(timer);resolve()}});child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code))})});
  const request=async(path,method='GET',body,cookie=cookies.admin)=>{
   const r=await fetch('http://localhost:3100/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
   return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  cookies.admin=(await request('/auth/login','POST',{email:'safety@example.test',password:'SafetyTest123!'})).cookie;
  assert.equal((await request('/operations','GET',undefined,'')).status,401);
  assert.equal((await request('/operations','GET',undefined,cookies.office)).status,403);
  assert.equal((await request('/driver/location','PUT',{lat:10.3,lng:123.9})).status,403);
  assert.equal((await request('/driver/location','PUT',{lat:10.3,lng:123.9},cookies.other)).status,200);
  assert.equal((await request('/driver/location','PUT',{lat:10.4,lng:123.91},cookies.other)).status,200);
  let data=(await request('/operations')).data;
  const lastLocation=data.drivers.find(d=>d.id===2);
  assert.deepEqual([lastLocation.latitude,lastLocation.longitude],[10.4,123.91]);
  assert.ok(lastLocation.location_updated_at);
  assert.equal(data.trips.find(t=>t.id===overdue).delivery_risk,'Overdue');
  assert.equal(data.trips.find(t=>t.id===overdue).assignment_unanswered,1);
  assert.equal(data.trips.find(t=>t.id===atRisk).delivery_risk,'At risk');
  assert.equal(data.trips.find(t=>t.id===queued).delivery_risk,'On schedule');
  assert.equal(data.trips.find(t=>t.id===recent).assignment_unanswered,0);
  assert.equal(data.trips.find(t=>t.id===delayed).delivery_risk,'At risk');
  assert.ok(!data.trips.some(t=>t.id===delivered));
  assert.ok(data.drivers.find(d=>d.id===1).last_sms_at);
  assert.equal(data.drivers.find(d=>d.id===2).last_sms_at,null);
  assert.ok(data.drivers.find(d=>d.id===2).last_app_at);
  assert.equal((await request('/drivers/2/availability','PUT',{unavailable:true},cookies.driver)).status,403);
  assert.equal((await request('/drivers/1/availability','PUT',{unavailable:'true'})).status,400);
  assert.equal((await request('/drivers/1/availability','PUT',{unavailable:true},cookies.driver)).status,200);
  data=(await request('/operations','GET',undefined,cookies.driver)).data;
  assert.equal(data.drivers.length,1);assert.equal(data.drivers[0].availability,'On trip');assert.equal(data.drivers[0].unavailable,1);
  assert.equal(data.drivers[0].location_updated_at,null);
  assert.equal(data.trips.length,1);
  const body={kind:'Cargo damage',severity:'High',location:'Depot',description:'Two crushed cartons',cargoAffected:'2 cartons',evidence:[png]};
  assert.equal((await request('/trips/'+overdue+'/reports','POST',body,cookies.other)).status,404);
  assert.equal((await request('/trips/'+queued+'/reports','POST',body)).status,409);
  const created=await request('/trips/'+overdue+'/reports','POST',body,cookies.driver);
  assert.equal(created.status,201);const reportId=created.data.id;
  let report=(await request('/trips/'+overdue+'/reports','GET',undefined,cookies.driver)).data.reports[0];
  assert.equal(report.cargo_affected,'2 cartons');assert.equal(report.evidence.length,1);
  const evidenceId=report.evidence[0].id;
  assert.equal((await request('/report-evidence/'+evidenceId,'GET',undefined,cookies.other)).status,404);
  assert.equal((await request('/report-evidence/'+evidenceId,'GET',undefined,cookies.office)).status,403);
  assert.equal((await request('/report-evidence/'+evidenceId,'GET',undefined,cookies.driver)).data.image,png);
  assert.equal((await request('/trip-reports/'+reportId+'/resolve','POST',{resolution:'Replaced'},cookies.driver)).status,403);
  assert.equal((await request('/trip-reports/'+reportId+'/resolve','POST',{resolution:''})).status,400);
  assert.equal((await request('/trip-reports/'+reportId+'/resolve','POST',{resolution:'Customer accepted replacements'})).status,200);
  assert.equal((await request('/trip-reports/'+reportId+'/resolve','POST',{resolution:'Again'})).status,409);
  assert.equal((await request('/trips/'+overdue,'DELETE')).status,409);
  await db.query("UPDATE trips SET status='Delivered' WHERE id=?",[overdue]);
  assert.equal((await request('/operations')).data.drivers.find(d=>d.id===1).availability,'Unavailable');
  assert.equal((await request('/trips/'+queued+'/assign','POST',{driverId:1})).status,409);
  assert.equal((await request('/drivers/1/availability','PUT',{unavailable:false})).status,200);
  const assigned=await Promise.all([atRisk,queued].map(id=>request('/trips/'+id+'/assign','POST',{driverId:1})));
  assert.deepEqual(assigned.map(r=>r.status).sort(),[200,409]);
  const [[history]]=await db.query('SELECT COUNT(*) count FROM trip_history WHERE trip_id=?',[overdue]);assert.equal(history.count,3);
  await db.query(migration);
  report=(await request('/trips/'+overdue+'/reports')).data.reports[0];assert.ok(report.resolved_at);assert.equal(report.evidence.length,1);
 }finally{
  if(child&&child.exitCode===null){child.kill();await once(child,'exit')}
  await db.query('DROP DATABASE `'+database+'`');await db.end();
 }
});
