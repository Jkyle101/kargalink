import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import {invoiceDocument} from './billing.js';
dotenv.config();
const fixture=()=>({companyName:'EHNCOR',companyAddress:'Cebu',companyPhone:'032 555 0123',companyEmail:'billing@example.test',companyWebsite:'example.test',customer:'ABC Trading Corporation',billingAddress:'Cebu',tin:'123-456-789',contactPerson:'Customer Contact',contactNumber:'0917 555 0101',paymentTerms:'15 Days',bookingReference:'BK-1025',tripTicket:'TT-204',callerName:'Booking Caller',vehicleType:'Closed van',vehicleSize:'10F',vehiclePlate:'NDA 4821',driverName:'Juan Dela Cruz',scheduledAt:'2026-12-12T07:30',pod:'POD-1025',paymentMethod:'Bank Transfer',remarks:'Completed delivery',preparedBy:'Billing staff',checkedBy:'Dispatcher',approvedBy:'Operations manager',receivedBy:'Customer representative',invoiceDate:'2026-12-12',dueDate:'2026-12-27',pickupTime:'2026-12-12T08:00',deliveryTime:'2026-12-12T11:20',items:[1500000,150000,80000,50000].map((unitPriceCents,i)=>({description:'Charge '+i,quantity:1,unitPriceCents})),vatRate:12,paidCents:0});
test('invoice totals match the template and ignore supplied totals',()=>{
 const d=invoiceDocument({...fixture(),totalCents:1,paymentStatus:'PAID'});
 assert.equal(d.subtotalCents,1780000);assert.equal(d.vatCents,213600);assert.equal(d.totalCents,1993600);assert.equal(d.balanceCents,1993600);assert.equal(d.paymentStatus,'UNPAID');
 assert.equal(invoiceDocument({...fixture(),paidCents:100}).paymentStatus,'PARTIALLY PAID');
 assert.equal(invoiceDocument({...fixture(),paidCents:1993600}).paymentStatus,'PAID');
 assert.equal(invoiceDocument({...fixture(),items:[{description:'Fraction',quantity:1.1,unitPriceCents:101}]}).subtotalCents,111);
});
test('reject invalid amounts, dates, customers, and line items',()=>{
 for(const change of [{customer:''},{companyEmail:'invalid'},{tripTicket:'  '},{vehicleSize:''},{approvedBy:''},{pickupTime:''},{scheduledAt:'2026-02-30T08:00'},{paidCents:''},{items:[{description:'No price',quantity:1,unitPriceCents:''}]},{dueDate:'2026-12-01'},{invoiceDate:'2026-02-30'},{items:[]},{items:[null]},{items:[{description:'Invalid',quantity:-1,unitPriceCents:1}]},{items:[{description:'Invalid',quantity:1.001,unitPriceCents:1}]},{vatRate:101},{paidCents:1993601},{paidCents:-1},{deliveryTime:'2026-12-11T11:20'}]) assert.throws(()=>invoiceDocument({...fixture(),...change}),e=>e.status===400);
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
  await db.query("INSERT INTO trip_history (trip_id,event,source) VALUES (?,'Cargo picked up','Driver update')",[id]);
  await db.query("INSERT INTO sms_messages (trip_id,driver_id,direction,body,status,external_id,phone) VALUES (?,1,'Incoming','Shipment update','Received','billing-test:1','+639175550101')",[id]);
  for(const path of ['/trips','/sms/history','/reports']) {
   assert.equal((await request(path)).status,401);
   assert.equal((await request(path,'GET',undefined,driver)).status,403);
   assert.equal((await request(path,'GET',undefined,dispatcher)).status,200);
  }
  const trips=await request('/trips','GET',undefined,office);
  assert.equal(trips.status,200);
  assert.deepEqual(trips.data.trips.map(t=>[t.id,t.status]),[[id,'In transit']]);
  const trip=await request('/trips/'+id,'GET',undefined,office);
  assert.equal(trip.status,200);
  assert.equal(trip.data.history[0].event,'Cargo picked up');
  assert.equal(trip.data.trip.pickup,'Cebu City');
  assert.equal(trip.data.trip.driver_latitude,undefined);
  assert.equal((await request('/trips/'+id,'GET',undefined,driver)).status,404);
  assert.equal((await request('/trips/'+id,'PUT',{},office)).status,403);
  assert.equal((await request('/trips/'+id,'DELETE',undefined,office)).status,403);
  assert.equal((await request('/trips/'+id+'/sms','POST',{message:'test'},office)).status,403);
  const sms=await request('/sms/history?page=1','GET',undefined,office);
  assert.equal(sms.status,200);
  assert.equal(sms.data.messages[0].body,'Shipment update');
  const smsConversations=await request('/sms/history/conversations','GET',undefined,office);
  assert.equal(smsConversations.status,200);
  assert.deepEqual(smsConversations.data.conversations.map(group=>group.trip_id),[id]);
  const smsConversation=await request('/sms/history?tripId='+id,'GET',undefined,office);
  assert.equal(smsConversation.status,200);
  assert.deepEqual(smsConversation.data.messages.map(message=>message.body),['Shipment update']);
  const reports=await request('/reports','GET',undefined,office);
  assert.equal(reports.status,200);
  assert.equal(reports.data.trips[0].id,id);
  assert.equal((await request('/reports?from=2099-01-01','GET',undefined,office)).data.summary.total,0);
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
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:{...fixture(),tripTicket:''},version:0},office)).status,400);
  assert.equal((await request('/billing/trips/'+id,'GET',undefined,office)).data.invoice,null);
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:fixture(),version:0},office)).status,200);
  details=(await request('/billing/trips/'+id,'GET',undefined,admin)).data;
  assert.match(details.invoice.number,/^INV-2026-\d{6}$/);assert.equal(details.invoice.document.totalCents,1993600);assert.equal(details.invoice.document.trip.pickup,'Cebu City');assert.equal(details.invoice.version,1);assert.equal(details.invoice.complete,true);assert.equal(details.invoice.document.tripTicket,'TT-204');assert.equal(details.invoice.document.vehicleSize,'10F');
  const [billingSummary]=(await request('/billing','GET',undefined,office)).data.trips;
  assert.deepEqual([billingSummary.invoice_date,Number(billingSummary.invoice_total_cents),Number(billingSummary.invoice_paid_cents)],['2026-12-12',1993600,0]);
  assert.equal('document' in billingSummary,false);
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:fixture(),version:0},admin)).status,409);
  const updates=await Promise.all([office,admin].map(cookie=>request('/billing/trips/'+id,'PUT',{document:{...fixture(),paidCents:100},version:1},cookie)));
  assert.deepEqual(updates.map(r=>r.status).sort(),[200,409]);
  const legacyDocument={...details.invoice.document,tripTicket:undefined,receivedBy:''};
  await db.query('UPDATE invoices SET document=? WHERE trip_id=?',[JSON.stringify(legacyDocument),id]);
  const incomplete=(await request('/billing/trips/'+id,'GET',undefined,office)).data.invoice;
  assert.equal(incomplete.complete,false);
  assert.equal(incomplete.number,details.invoice.number);
  assert.equal((await request('/billing/trips/'+id,'PUT',{document:{...fixture(),paidCents:100},version:incomplete.version},office)).status,200);
  await db.query("UPDATE drivers SET name='Changed driver' WHERE id=1");
  details=(await request('/billing/trips/'+id,'GET',undefined,office)).data;
  assert.equal(details.invoice.document.trip.driver_name,'Juan Dela Cruz');assert.equal(details.invoice.document.paidCents,100);
  assert.equal((await request('/trips/'+id,'DELETE',undefined,admin)).status,409);
  assert.equal((await request('/trips/'+id,'PUT',{pickup:'Changed',destination:'Mandaue',cargo:'Cargo',deadline:'2026-12-12T12:00'},admin)).status,409);
  const samplePath='/billing/sample-transactions';
  for(const cookie of [office,dispatcher,driver]){
   assert.equal((await request(samplePath,'POST',undefined,cookie)).status,403);
   assert.equal((await request(samplePath,'DELETE',undefined,cookie)).status,403);
  }
  const generated=await Promise.all([1,2].map(()=>request(samplePath,'POST',undefined,admin)));
  assert.deepEqual(generated.map(response=>response.status),[201,201]);
  const [firstSample,secondSample]=generated.map(response=>response.data);
  assert.notEqual(firstSample.number,secondSample.number);
  const sample=await request('/billing/trips/'+firstSample.id,'GET',undefined,office);
  assert.equal(sample.data.trip.is_sample,1);
  assert.equal(sample.data.invoice.complete,true);
  assert.match(sample.data.invoice.number,/^SAMPLE-INV-\d{4}-\d+$/);
  assert.equal(sample.data.invoice.document.totalCents,784000);
  assert.equal((await request('/reports','GET',undefined,office)).data.summary.total,1);
  assert.equal((await request('/trips','GET',undefined,office)).data.trips.length,1);
  assert.equal((await request('/dashboard','GET',undefined,admin)).data.trips.length,1);
  assert.equal((await request('/billing','GET',undefined,office)).data.trips.filter(trip=>trip.is_sample).length,2);
  assert.equal((await request(samplePath,'DELETE',undefined,admin)).data.removed,2);
  assert.equal((await request(samplePath,'DELETE',undefined,admin)).data.removed,0);
  const remaining=(await request('/billing','GET',undefined,office)).data.trips;
  assert.deepEqual(remaining.map(trip=>trip.id),[id]);
  assert.equal((await request('/billing/trips/'+id,'GET',undefined,office)).data.invoice.number,details.invoice.number);
  assert.equal((await request('/auth/logout','POST',undefined,office)).status,200);
  assert.equal((await request('/billing','GET',undefined,office)).status,401);
 } finally {
  if(child&&child.exitCode===null){child.kill();await once(child,'exit')}
  await db.query('DROP DATABASE `'+database+'`');await db.end();
 }
});
