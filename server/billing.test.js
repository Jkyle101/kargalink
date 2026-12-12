import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import {invoiceDocument} from './billing.js';
dotenv.config();
const fixture=()=>({companyName:'EHNCOR',companyAddress:'Cebu',companyPhone:'',companyEmail:'',companyWebsite:'',customer:'ABC Trading Corporation',billingAddress:'Cebu',tin:'',contactPerson:'',contactNumber:'',paymentTerms:'15 Days',bookingReference:'BK-1025',pod:'POD-1025',paymentMethod:'Bank Transfer',remarks:'Completed delivery',preparedBy:'Billing staff',checkedBy:'',approvedBy:'',receivedBy:'',invoiceDate:'2026-12-12',dueDate:'2026-12-27',pickupTime:'2026-12-12T08:00',deliveryTime:'2026-12-12T11:20',items:[1500000,150000,80000,50000].map((unitPriceCents,i)=>({description:'Charge '+i,quantity:1,unitPriceCents})),vatRate:12,paidCents:0});
test('invoice totals match the template and ignore supplied totals',()=>{
 const d=invoiceDocument({...fixture(),totalCents:1,paymentStatus:'PAID'});
 assert.equal(d.subtotalCents,1780000);assert.equal(d.vatCents,213600);assert.equal(d.totalCents,1993600);assert.equal(d.balanceCents,1993600);assert.equal(d.paymentStatus,'UNPAID');
 assert.equal(invoiceDocument({...fixture(),paidCents:100}).paymentStatus,'PARTIALLY PAID');
 assert.equal(invoiceDocument({...fixture(),paidCents:1993600}).paymentStatus,'PAID');
 assert.equal(invoiceDocument({...fixture(),items:[{description:'Fraction',quantity:1.1,unitPriceCents:101}]}).subtotalCents,111);
});
test('reject invalid amounts, dates, customers, and line items',()=>{
 for(const change of [{customer:''},{dueDate:'2026-12-01'},{invoiceDate:'2026-02-30'},{items:[]},{items:[null]},{items:[{description:'Invalid',quantity:-1,unitPriceCents:1}]},{items:[{description:'Invalid',quantity:1.001,unitPriceCents:1}]},{vatRate:101},{paidCents:1993601},{paidCents:-1},{deliveryTime:'2026-12-11T11:20'}]) assert.throws(()=>invoiceDocument({...fixture(),...change}),e=>e.status===400);
});
test('billing workflow, role permissions, snapshots, and concurrent saves', {timeout:30000},async()=>{
 const database='kargalink_billing_test_'+process.pid;
 assert.match(database,/^kargalink_billing_test_\d+$/);
 const db=await mysql.createConnection({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',multipleStatements:true,dateStrings:true});
 let child;
 try {
  const schema=(await readFile(new URL('./schema.sql',import.meta.url),'utf8')).replaceAll('kargalink',database);
  await db.query(schema);
  await db.query(await readFile(new URL('./fixtures/drivers.sql',import.meta.url),'utf8'));
  // Verify migration is repeatable against a fresh schema.
  await db.query(await readFile(new URL('./billing-migration.sql',import.meta.url),'utf8'));
  await db.query(await readFile(new URL('./billing-migration.sql',import.meta.url),'utf8'));
  child=spawn(process.execPath,['server/index.js'],{env:{...process.env,DB_NAME:database,PORT:'3098',ADMIN_EMAIL:'billing-test@example.test',ADMIN_PASSWORD:'BillingTest123!'},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('Server startup timed out')),10000);
   child.stdout.on('data',data=>{if(String(data).includes('API running')){clearTimeout(timer);resolve()}});
   child.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited: '+code))});
  });
  const request=async(path,method='GET',body,cookie)=>{
   const response=await fetch('http://localhost:3098/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
   const data=await response.json();return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const login=async email=>{const result=await request('/auth/login','POST',{email,password:'BillingTest123!'});assert.equal(result.status,200);return result.cookie};
  const admin=await login('billing-test@example.test');
  for(const role of ['office_staff','dispatcher','driver']) assert.equal((await request('/admin/users','POST',{name:role,email:role+'@example.test',password:'BillingTest123!',role},admin)).status,201);
  const office=await login('office_staff@example.test'),dispatcher=await login('dispatcher@example.test'),driver=await login('driver@example.test');
  assert.equal((await request('/admin/users','GET',undefined,admin)).data.users.filter(u=>u.role==='office_staff'&&u.email==='office_staff@example.test').length,1);
  for(const cookie of [dispatcher,driver]) assert.equal((await request('/billing','GET',undefined,cookie)).status,403);
  assert.equal((await request('/billing')).status,401);
  for(const [path,method,body] of [['/dashboard','GET'],['/admin/users','GET'],['/trips','POST',{}],['/messages','POST',{}],['/trips/1/chat','POST',{message:'test'}]]) assert.equal((await request(path,method,body,office)).status,403);
  const [result]=await db.query("INSERT INTO trips (code,pickup,destination,cargo,deadline,status,driver_id,truck_id) VALUES ('TRIP999001','Cebu City','Mandaue City','Cargo','2026-12-12 12:00:00','In transit',1,1)");
  const id=result.insertId;
  assert.equal((await request('/billing','GET',undefined,office)).data.trips.length,0);
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:fixture(),version:0},office)).status,409);
  assert.equal((await request('/messages','POST',{driverId:1,message:'TRIP999001 DELIVERED'},dispatcher)).data.accepted,true);
  assert.equal((await request('/billing','GET',undefined,office)).data.trips.length,0);
  assert.equal((await request('/trips/'+id+'/verify-delivery','POST',{},office)).status,403);
  const verified=await Promise.all([admin,dispatcher].map(cookie=>request('/trips/'+id+'/verify-delivery','POST',{},cookie)));
  assert.deepEqual(verified.map(r=>r.status),[200,200]);
  const [[records]]=await db.query('SELECT COUNT(*) count FROM billing_records WHERE trip_id=?',[id]);assert.equal(records.count,1);
  let ready=await request('/billing','GET',undefined,office);assert.equal(ready.data.trips.length,1);assert.equal(ready.data.trips[0].invoice_id,null);
  let details=await request('/billing/trips/'+id,'GET',undefined,office);assert.equal(details.data.history.at(-1).event,'Delivery completed');
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:fixture(),version:0},dispatcher)).status,403);
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:fixture(),version:0},office)).status,200);
  details=(await request('/billing/trips/'+id,'GET',undefined,admin)).data;
  assert.match(details.invoice.number,/^INV-2026-\d{6}$/);assert.equal(details.invoice.document.totalCents,1993600);assert.equal(details.invoice.document.trip.pickup,'Cebu City');assert.equal(details.invoice.version,1);
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:fixture(),version:0},admin)).status,409);
  const updates=await Promise.all([office,admin].map(cookie=>request('/billing/trips/'+id,'PUT',{document:{...fixture(),paidCents:100},version:1},cookie)));
  assert.deepEqual(updates.map(r=>r.status).sort(),[200,409]);
  await db.query("UPDATE drivers SET name='Changed driver' WHERE id=1");
  details=(await request('/billing/trips/'+id,'GET',undefined,office)).data;
  assert.equal(details.invoice.document.trip.driver_name,'Juan Dela Cruz');assert.equal(details.invoice.document.paidCents,100);
  assert.equal((await request('/trips/'+id,'DELETE',undefined,admin)).status,409);
  assert.equal((await request('/trips/'+id,'PUT',{pickup:'Changed',destination:'Mandaue',cargo:'Cargo',deadline:'2026-12-12T12:00'},admin)).status,409);
  assert.equal((await request('/auth/logout','POST',undefined,office)).status,200);
  assert.equal((await request('/billing','GET',undefined,office)).status,401);
 } finally {
  if(child&&child.exitCode===null){child.kill();await once(child,'exit')}
  await db.query('DROP DATABASE `'+database+'`');await db.end();
 }
});
