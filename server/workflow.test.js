import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

test('real signed SMS, durable replies, delivery verification, reports and migration preservation',{timeout:30000},async()=>{
 const database='kargalink_workflow_test_'+process.pid;
 assert.match(database,/^kargalink_workflow_test_\d+$/);
 const db=await mysql.createConnection({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',multipleStatements:true,dateStrings:true});
 const sends=[];
 const gateway=http.createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  assert.equal(req.headers.authorization,'Basic '+Buffer.from('test:test').toString('base64'));
  sends.push(JSON.parse(body));res.writeHead(202,{'Content-Type':'application/json'});res.end('{}');
 });
 let child;
 try {
  gateway.listen(0,'127.0.0.1');await once(gateway,'listening');
  await db.query((await readFile(new URL('./schema.sql',import.meta.url),'utf8')).replaceAll('kargalink',database));
  await db.query(await readFile(new URL('./fixtures/drivers.sql',import.meta.url),'utf8'));
  const [legacy]=await db.query("INSERT INTO trips (code,pickup,destination,cargo,deadline,status) VALUES ('TRIP800000','A','B','Old delivery','2026-12-12 12:00','Delivered')");
  const migration=await readFile(new URL('./workflow-migration.sql',import.meta.url),'utf8');
  await db.query(migration);await db.query(migration);
  const [[backfill]]=await db.query('SELECT COUNT(*) count FROM billing_records WHERE trip_id=?',[legacy.insertId]);assert.equal(backfill.count,1);
  await db.query("UPDATE drivers SET phone='+639175550101',secondary_phone='+639185550101' WHERE id=1");
  await db.query("UPDATE drivers SET phone='+639175550102' WHERE id=2");
  const [insert]=await db.query("INSERT INTO trips (code,pickup,destination,cargo,deadline,status,driver_id) VALUES ('TRIP800001','A','B','Cargo','2099-12-12 12:00','Assigned',1)");
  const id=insert.insertId;
  child=spawn(process.execPath,['server/index.js'],{env:{...process.env,DB_NAME:database,PORT:'3099',ADMIN_EMAIL:'workflow@example.test',ADMIN_PASSWORD:'WorkflowTest123!',SMS_WEBHOOK_SECRET:'test-secret',SMS_GATEWAY_URL:'http://127.0.0.1:'+gateway.address().port,SMS_GATEWAY_USER:'test',SMS_GATEWAY_PASSWORD:'test',SMS_GATEWAY_PHONE:'09175550103'},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),10000);child.stdout.on('data',chunk=>{if(String(chunk).includes('API running')){clearTimeout(timer);resolve()}});child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code))})});
  const request=async(path,method='GET',body,cookie)=>{
   const r=await fetch('http://localhost:3099/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
   return {status:r.status,data:r.status===204?null:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  const admin=(await request('/auth/login','POST',{email:'workflow@example.test',password:'WorkflowTest123!'})).cookie;
  let sequence=0;
  const sms=async(message,{messageId='msg-'+(++sequence),sender='09175550101',valid=true,event='sms:received',timestamp=String(Math.floor(Date.now()/1000))}={})=>{
   const body=JSON.stringify({event,deviceId:'test-device',payload:{sender,message,messageId}});
   const signature=crypto.createHmac('sha256','test-secret').update(body).update(timestamp).digest('hex');
   return fetch('http://localhost:3099/api/sms/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Timestamp':timestamp,'X-Signature':valid?signature:'0'.repeat(64)},body});
  };
  const status=async()=>{const [[t]]=await db.query('SELECT status FROM trips WHERE id=?',[id]);return t.status};
  assert.equal((await sms('ACCEPT',{valid:false})).status,401);
  assert.equal((await sms('ACCEPT',{timestamp:'1'})).status,401);
  assert.equal(await status(),'Assigned');
  assert.equal((await request('/trips/'+id+'/verify-delivery','POST',{},admin)).status,409);
  // Neither invalid Trip IDs nor unauthorized phone numbers can change status or history.
  const unchanged=async(message,options)=>{
   const [[before]]=await db.query('SELECT COUNT(*) count FROM trip_history WHERE trip_id=?',[id]);
   assert.equal((await sms(message,options)).status,204);
   assert.equal(await status(),'Assigned');
   const [[after]]=await db.query('SELECT COUNT(*) count FROM trip_history WHERE trip_id=?',[id]);
   assert.equal(after.count,before.count);
  };
  for(const message of ['ACCEPT','START','DELIVERED','TRIP800001x START','800001 START','TRIP999999 START','TRIP800001 START extra','TRIP800001 DELIVERED']) await unchanged(message);
  await unchanged('TRIP800001 START',{sender:'09175550102'});
  await unchanged('TRIP800001 START',{sender:'09179999999'});
  await unchanged('TRIP800001 START',{sender:'invalid phone'});
  // A shared number is ambiguous even if one matching driver owns the trip.
  await db.query("UPDATE drivers SET secondary_phone='+639175550101' WHERE id=2");
  await unchanged('TRIP800001 START');
  await db.query('UPDATE drivers SET secondary_phone=NULL WHERE id=2');
  const missingId=await request('/messages','POST',{driverId:1,message:'START'},admin);
  assert.equal(missingId.data.accepted,false);assert.equal(await status(),'Assigned');
  for(const [command,expected] of [['ACCEPT','Accepted'],['START','In transit'],['DELAY','Delayed'],['START','In transit'],['ARRIVED','Arrived'],['DELIVERED','Delivery reported']]){
   const messageId='command-'+command+'-'+(++sequence);
   const text='TRIP800001 '+command;
   assert.equal((await sms(text,{messageId,sender:command==='ACCEPT'?'09175550101':'09185550101'})).status,204);
   assert.equal(await status(),expected);
   const [[before]]=await db.query('SELECT COUNT(*) count FROM sms_messages');
   await sms(text,{messageId,sender:command==='ACCEPT'?'09175550101':'09185550101'});
   const [[after]]=await db.query('SELECT COUNT(*) count FROM sms_messages');assert.equal(after.count,before.count);
  }
  assert.equal((await request('/billing','GET',undefined,admin)).data.trips.some(t=>t.id===id),false);
  const dashboard=(await request('/dashboard','GET',undefined,admin)).data;
  assert.equal(dashboard.trips.find(t=>t.id===id).status,'Delivery reported');
  assert.equal((await request('/trips/'+id,'DELETE',undefined,admin)).status,409);
  const verified=await Promise.all([1,2].map(()=>request('/trips/'+id+'/verify-delivery','POST',{},admin)));
  assert.deepEqual(verified.map(r=>r.status),[200,200]);assert.equal(await status(),'Delivered');
  const ready=(await request('/billing','GET',undefined,admin)).data.trips.find(t=>t.id===id);assert.ok(ready.billing_record_id);assert.equal(ready.invoice_id,null);
  const report=(await request('/reports','GET',undefined,admin)).data;
  assert.equal(report.summary.completed,2);assert.equal(report.summary.delayedTrips,1);assert.equal(report.summary.delayEvents,1);assert.equal(report.summary.onTimeRate,100);assert.equal(report.summary.measuredDeliveries,1);
  assert.equal((await request('/reports?from=2026-02-30','GET',undefined,admin)).status,400);
  assert.equal((await request('/reports?from=2099-01-01','GET',undefined,admin)).data.summary.total,0);
  // Ordinary texts and unknown senders remain searchable, including unmatched messages.
  await sms('Customer is unloading');await sms('Unregistered driver message',{sender:'09179999999'});
  const history=(await request('/sms/history','GET',undefined,admin)).data.messages;
  assert.ok(history.some(m=>m.phone==='+639179999999'&&!m.trip_id));
  // Wait only for this local mock's queued outbox; no external gateway is contacted.
  for(let attempt=0;attempt<80;attempt++){
   const [[pending]]=await db.query("SELECT COUNT(*) count FROM sms_messages WHERE status IN ('Pending','Submitting')");
   if(!pending.count)break;
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  const [outgoing]=await db.query("SELECT * FROM sms_messages WHERE direction='Outgoing'");
  assert.ok(outgoing.length>=8);assert.equal(sends.length,outgoing.length);assert.ok(outgoing.every(m=>m.status==='Queued'));
  assert.ok(sends.some(m=>m.message.includes('Awaiting dispatcher verification')));
  await sms('',{event:'sms:delivered',messageId:outgoing[0].external_id.slice(4)});
  const [[receipt]]=await db.query('SELECT status FROM sms_messages WHERE id=?',[outgoing[0].id]);assert.equal(receipt.status,'Delivered');
  await sms('',{event:'sms:sent',messageId:outgoing[0].external_id.slice(4)});
  const [[lateReceipt]]=await db.query('SELECT status FROM sms_messages WHERE id=?',[outgoing[0].id]);assert.equal(lateReceipt.status,'Delivered');
  const [simulation]=await db.query("INSERT INTO trips (code,pickup,destination,cargo,deadline,status,driver_id) VALUES ('TRIP800002','A','B','Cargo','2099-12-12 12:00','Assigned',1),('TRIP800003','B','C','Cargo','2099-12-12 12:00','Assigned',1)");
  const selected=simulation.insertId;
  const simulate=message=>request('/messages','POST',{tripId:selected,message},admin);
  const wrongTrip=await simulate('TRIP800003 START');
  assert.equal(wrongTrip.data.accepted,false);
  assert.equal(wrongTrip.data.tripId,selected);
  const invalid=await simulate('START');
  assert.equal(invalid.data.accepted,false);
  const accepted=await simulate('TRIP800002 ACCEPT');
  assert.equal(accepted.data.status,'Accepted');
  const {messages}= (await request('/trips/'+selected+'/messages','GET',undefined,admin)).data;
  assert.equal(messages.length,6);
  assert.ok(messages.every(message=>message.source==='Simulator'));
  assert.deepEqual(messages.slice(-2).map(message=>[message.direction,message.result]),[['Incoming','Accepted'],['Outgoing','Acknowledgment']]);
  const [[otherTrip]]=await db.query("SELECT status FROM trips WHERE code='TRIP800003'");
  assert.equal(otherTrip.status,'Assigned');
  const [driverUser]=await db.query("INSERT INTO users (name,email,password_hash,role) VALUES ('Online driver','online-driver@example.test','unused','driver')");
  const token=crypto.randomBytes(32).toString('hex');
  const driverCookie='kargalink_session='+token;
  await db.query('INSERT INTO user_sessions (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 1 HOUR))',[driverUser.insertId,crypto.createHash('sha256').update(token).digest('hex')]);
  await db.query('UPDATE drivers SET user_id=? WHERE id=1',[driverUser.insertId]);
  await db.query("INSERT INTO driver_selfies (driver_id,mime,image) VALUES (1,'image/png','test')");
  await db.query("UPDATE trips SET driver_id=2 WHERE code='TRIP800003'");
  const chat='/trips/'+selected+'/chat';
  const update=action=>request(chat,'POST',{action},driverCookie);
  assert.equal((await request('/trips/'+selected,'GET',undefined,driverCookie)).data.smsGatewayPhone,'+639175550103');
  assert.equal((await request(chat,'POST',{message:'Waiting at the loading area'},driverCookie)).status,201);
  assert.equal((await request(chat,'POST',{action:'START'},admin)).status,403);
  assert.equal((await request('/trips/'+(selected+1)+'/chat','POST',{action:'START'},driverCookie)).status,404);
  assert.equal((await update('DELIVERED')).status,409);
  assert.equal((await update('START')).status,201);
  const [online]=await db.query("SELECT direction,body,status,phone FROM sms_messages WHERE trip_id=? ORDER BY id",[selected]);
  assert.deepEqual(online.map(row=>[row.direction,row.body]),[['Incoming','Waiting at the loading area'],['Incoming','TRIP800002 START'],['Outgoing','TRIP800002: Status updated to In transit.']]);
  assert.ok(online.every(row=>row.status==='In-app'&&row.phone===''));
  const [[onlineHistory]]=await db.query('SELECT event,source FROM trip_history WHERE trip_id=? ORDER BY id DESC LIMIT 1',[selected]);
  assert.deepEqual(onlineHistory,{event:'Cargo picked up',source:'Online update'});
  assert.equal(sends.length,outgoing.length);

  const extraMessages=Array.from({length:18},(_,i)=>[selected,1,'Outgoing','History message '+i,'In-app','history-test:'+i,'']);
  await db.query('INSERT INTO sms_messages (trip_id,driver_id,direction,body,status,external_id,phone) VALUES ?',[extraMessages]);
  const conversationsPath='/sms/history/conversations';
  const grouped=await request(conversationsPath,'GET',undefined,admin);
  assert.equal(grouped.status,200);
  assert.equal(grouped.data.hasNext,false);
  assert.deepEqual(grouped.data.conversations.map(group=>group.trip_id),[selected,null,id]);
  assert.equal(Number(grouped.data.conversations[0].message_count),21);
  assert.equal(grouped.data.conversations[0].trip_code,'TRIP800002');
  assert.equal((await request(conversationsPath,'GET',undefined,driverCookie)).status,403);

  const conversationPath='/sms/history?tripId='+selected;
  const latest=(await request(conversationPath,'GET',undefined,admin)).data;
  assert.equal(latest.hasNext,true);
  assert.equal(latest.messages.length,20);
  assert.equal(latest.messages[0].body,'History message 17');
  assert.ok(latest.messages.every(message=>message.trip_id===selected));
  const oldest=(await request(conversationPath+'&page=2','GET',undefined,admin)).data;
  assert.equal(oldest.hasNext,false);
  assert.deepEqual(oldest.messages.map(message=>message.body),['Waiting at the loading area']);
  const unmatched=(await request('/sms/history?tripId=unmatched','GET',undefined,admin)).data.messages;
  assert.ok(unmatched.some(message=>message.body==='Unregistered driver message'));
  assert.ok(unmatched.every(message=>message.trip_id===null));
  assert.equal((await request('/sms/history?tripId=invalid','GET',undefined,admin)).status,400);
 } finally {
  if(child&&child.exitCode===null){child.kill();await once(child,'exit')}
  await new Promise(resolve=>gateway.close(resolve));
  await db.query('DROP DATABASE `'+database+'`');await db.end();
 }
});
