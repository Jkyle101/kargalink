import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import {migrateTripLog} from './trip-log-migration.js';
dotenv.config();

test('admin truck creation and standing rider assignments survive trip creation and enforce conflicts',{timeout:30000},async()=>{
 const database='kargalink_fleet_test_'+process.pid;
 const db=await mysql.createConnection({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',multipleStatements:true,dateStrings:true});
 let child;
 try {
  await db.query((await readFile(new URL('./schema.sql',import.meta.url),'utf8')).replaceAll('kargalink',database));
  await db.query(await readFile(new URL('./fixtures/drivers.sql',import.meta.url),'utf8'));
  const migration=await readFile(new URL('./fleet-migration.sql',import.meta.url),'utf8');
  await db.query(migration);await db.query(migration);
  await db.query('ALTER TABLE trucks DROP COLUMN vehicle_type, DROP COLUMN vehicle_size');
  await db.query('ALTER TABLE trips DROP COLUMN booking_number, DROP COLUMN trip_ticket, DROP COLUMN customer_name, DROP COLUMN caller_name, DROP COLUMN scheduled_at');
  await migrateTripLog(db);await migrateTripLog(db);
  const cookies={};
  for(const role of ['admin','dispatcher','driver','office_staff']) {
   const [u]=await db.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',[role,role+'@fleet.test','unused',role]);
   const token=crypto.randomBytes(32).toString('hex');cookies[role]='kargalink_session='+token;
   await db.query('INSERT INTO user_sessions (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 1 DAY))',[u.insertId,crypto.createHash('sha256').update(token).digest('hex')]);
   if(role==='driver') {
    await db.query('UPDATE drivers SET user_id=? WHERE id=1',[u.insertId]);
    await db.query("INSERT INTO driver_selfies (driver_id,mime,image) VALUES (1,'image/png',?)",[Buffer.from('test')]);
   }
  }
  child=spawn(process.execPath,['server/index.js'],{env:{...process.env,DB_NAME:database,PORT:'3097',ADMIN_EMAIL:'admin@fleet.test'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),10000);child.stdout.on('data',chunk=>{if(String(chunk).includes('API running')){clearTimeout(timer);resolve()}});child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code))})});
  const request=async(path,method='GET',body,role='admin')=>{
   const r=await fetch('http://localhost:3097/api'+path,{method,headers:{'Content-Type':'application/json',Cookie:cookies[role]},body:body===undefined?undefined:JSON.stringify(body)});
   return {status:r.status,data:await r.json()};
  };
  for(const role of ['dispatcher','driver','office_staff']) {
   assert.equal((await request('/admin/trucks','POST',{plate:'DENIED',model:'Truck'},role)).status,403);
   assert.equal((await request('/admin/trucks/1/assignment','PUT',{driverId:1},role)).status,403);
  }
  for(const body of [{plate:' ',model:'Truck'},{plate:'A',model:''},{plate:'A'.repeat(31),model:'Truck'}]) assert.equal((await request('/admin/trucks','POST',body)).status,400);
  const vehicle={plate:' fleet 100 ',model:'Isuzu N-Series',vehicleType:'Closed van',vehicleSize:'10F'};
  assert.equal((await request('/admin/trucks','POST',{...vehicle,vehicleSize:''})).status,400);
  const created=await request('/admin/trucks','POST',vehicle);
  assert.equal(created.status,201);const truckId=created.data.id;
  assert.equal((await request('/admin/trucks','POST',{...vehicle,plate:'FLEET 100'})).status,409);
  const truckPath='/admin/trucks/'+truckId;
  assert.equal((await request(truckPath,'PUT',{...vehicle,vehicleSize:'14F'},'dispatcher')).status,403);
  assert.equal((await request(truckPath,'PUT',{...vehicle,vehicleSize:'14F'})).status,200);
  const path=truckPath+'/assignment';
  assert.equal((await request(path,'PUT',{driverId:99999})).status,404);
  assert.equal((await request(path,'PUT',{driverId:''})).status,400);
  assert.equal((await request(path,'PUT',{driverId:1})).status,200);
  assert.equal((await request('/admin/trucks/1/assignment','PUT',{driverId:1})).status,409);
  let dashboard=(await request('/dashboard')).data;
  assert.equal(dashboard.trips.length,0);
  assert.equal(dashboard.drivers.find(d=>d.id===1).vehicle_plate,'FLEET 100');
  assert.equal(dashboard.trucks.find(t=>t.id===truckId).assigned_driver_id,1);
  const tripFields={pickup:'A',destination:'B',cargo:'Boxes',deadline:'2099-12-12T12:00',customerName:'Customer',callerName:'Caller',scheduledAt:'2099-12-12T08:00'};
  assert.equal((await request('/trips','POST',{...tripFields,scheduledAt:'2099-02-30T08:00'})).status,400);
  const [trip,second]=await Promise.all([
   request('/trips','POST',tripFields),
   request('/trips','POST',{...tripFields,pickup:'C',destination:'D',bookingNumber:'00322',tripTicket:'TT-001'})
  ]);
  for(const createdTrip of [trip,second]) {
   assert.equal(createdTrip.status,201);
   const number=String(createdTrip.data.id).padStart(6,'0');
   assert.equal(createdTrip.data.bookingNumber,'BK-'+number);
   assert.equal(createdTrip.data.tripTicket,'TT-'+number);
  }
  assert.notEqual(trip.data.id,second.data.id);
  const tripPath='/trips/'+trip.data.id;
  assert.equal((await request(tripPath,'PUT',{...tripFields,cargo:'Pallets',bookingNumber:'00322',tripTicket:''})).status,200);
  const loggedTrip=(await request(tripPath,'GET',undefined,'office_staff')).data.trip;
  assert.deepEqual([loggedTrip.booking_number,loggedTrip.trip_ticket,loggedTrip.cargo,loggedTrip.customer_name,loggedTrip.caller_name,loggedTrip.scheduled_at],[trip.data.bookingNumber,trip.data.tripTicket,'Pallets','Customer','Caller','2099-12-12 08:00:00']);
  assert.equal((await request('/trips/'+trip.data.id+'/assign','POST',{driverId:1},'dispatcher')).status,200);
  const assigned=(await request(tripPath,'GET',undefined,'office_staff')).data.trip;
  assert.deepEqual([assigned.truck_plate,assigned.vehicle_type,assigned.vehicle_size],['FLEET 100','Closed van','14F']);
  assert.equal((await request(path,'PUT',{driverId:null})).status,409);
  assert.equal((await request(path,'PUT',{driverId:2})).status,409);
  await db.query("UPDATE trips SET status='Delivered' WHERE id=?",[trip.data.id]);
  assert.equal((await request('/dashboard')).data.trucks.find(t=>t.id===truckId).assigned_driver_id,1);
  // Profile vehicles cannot claim a truck reserved for a different rider.
  await db.query("UPDATE drivers SET vehicle_type='Truck',vehicle_model='Other',vehicle_plate='FLEET 100' WHERE id=2");
  assert.equal((await request('/trips/'+second.data.id+'/assign','POST',{driverId:2})).status,409);
  assert.equal((await request(path,'PUT',{driverId:null})).status,200);
  const results=await Promise.all([truckId,1].map(id=>request('/admin/trucks/'+id+'/assignment','PUT',{driverId:2})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  await db.query(migration);
  const [[count]]=await db.query('SELECT COUNT(*) count FROM truck_assignments WHERE driver_id=2');assert.equal(count.count,1);
  const [legacy]=await db.query("INSERT INTO trips (code,pickup,destination,cargo,deadline,booking_number,trip_ticket) VALUES ('TRIP999','A','B','Boxes','2099-12-12','00322','TT-001')");
  const legacyPath='/trips/'+legacy.insertId;
  assert.equal((await request(legacyPath,'PUT',tripFields)).status,200);
  const legacyTrip=(await request(legacyPath)).data.trip;
  assert.deepEqual([legacyTrip.booking_number,legacyTrip.trip_ticket],['00322','TT-001']);
 } finally {
  if(child&&child.exitCode===null){child.kill();await once(child,'exit');}
  await db.query('DROP DATABASE IF EXISTS `'+database+'`');await db.end();
 }
});
