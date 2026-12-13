import {ensureDefaultAccounts} from './seed-accounts.js';
import {registerFleet} from './fleet.js';
import {tripLogValues,validLocalMinute} from './trip-log.js';
﻿import express from 'express';
import {registerSafety} from './safety.js';
import {registerBilling} from './billing.js';
import {applyCommand,commandPattern,queueReply,createSmsWorker,registerWorkflow} from './workflow.js';
import cors from 'cors';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
dotenv.config();
const app = express();
const pool = mysql.createPool({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'kargalink', connectionLimit: 10, dateStrings: true });
const flushSms=createSmsWorker(pool);
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173').split(',').map(origin=>origin.trim()).filter(Boolean);
app.use('/api', cors({origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)), credentials: true}));
app.use((req,res,next)=>express.json({limit:((req.path==='/api/auth/register'&&req.method==='POST')||(req.path==='/api/driver/profile'&&req.method==='PUT'))?'3mb':(/^\/api\/trips\/\d+\/reports$/.test(req.path)&&req.method==='POST')?'1mb':'16kb',verify:(req,_res,buf)=>{req.rawBody=buf;}})(req,res,next));
const route = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const transaction = async fn => { const c = await pool.getConnection(); try { await c.beginTransaction(); const result = await fn(c); await c.commit(); return result; } catch(e) { await c.rollback(); throw e; } finally { c.release(); } };
const fail = (status,message) => Object.assign(new Error(message), { status });
const phoneNumber = value => { const s=String(value||'').replace(/[\s()-]/g,''); const ph=s.match(/^(?:\+63|63|0)(9\d{9})$/); if(ph) return '+63'+ph[1]; return /^\+[1-9]\d{7,14}$/.test(s)?s:null; };
const contactNumbers = body => { const phone=phoneNumber(body.phone); const raw=typeof body.secondaryPhone==='string'?body.secondaryPhone.trim():''; const secondaryPhone=raw?phoneNumber(raw):null; if(!phone || (raw&&!secondaryPhone)) throw fail(400,'Enter valid contact numbers, including the country code.'); if(secondaryPhone===phone) throw fail(400,'The second contact number must be different.'); return {phone,secondaryPhone}; };
app.post('/api/sms/webhook', route(async (req,res)=>{
 const secret=process.env.SMS_WEBHOOK_SECRET, timestamp=String(req.get('X-Timestamp')||''), signature=String(req.get('X-Signature')||'').toLowerCase();
 if(!secret || !/^\d+$/.test(timestamp) || Math.abs(Date.now()/1000-Number(timestamp))>300 || !/^[a-f0-9]{64}$/.test(signature)) throw fail(401,'Invalid webhook signature.');
 const expected=crypto.createHmac('sha256',secret).update(req.rawBody).update(timestamp).digest();
 if(!crypto.timingSafeEqual(expected,Buffer.from(signature,'hex'))) throw fail(401,'Invalid webhook signature.');
 const {event,payload,deviceId}=req.body;
 if(event==='sms:received') {
  const from=phoneNumber(payload?.sender||payload?.phoneNumber), body=typeof payload?.message==='string'?payload.message.trim():'';
  if(!from || !body || !payload?.messageId || !deviceId) return res.sendStatus(204);
  await transaction(async c=>{
   const [drivers]=await c.query('SELECT id FROM drivers WHERE phone=? OR secondary_phone=?',[from,from]);
   let driverId=null,tripId=null;
   if(drivers.length===1) { driverId=drivers[0].id; const [trips]=await c.query("SELECT id FROM trips WHERE driver_id=? AND status IN ('Assigned','Accepted','In transit','Delayed','Arrived') ORDER BY id DESC LIMIT 2",[driverId]); if(trips.length===1) tripId=trips[0].id; }
   const [inserted]=await c.query("INSERT IGNORE INTO sms_messages (trip_id,driver_id,direction,body,status,external_id,phone) VALUES (?,?,?,?,?,?,?)",[tripId,driverId,'Incoming',body.slice(0,500),'Received',`in:${deviceId}:${payload.messageId}`,from]);
   if(inserted.affectedRows && driverId) {
    let result;
    if(!/^LOCATION\b/i.test(body)) {
     result=await applyCommand(c,driverId,body,'SMS');
     // Keep arbitrary texts in the conversation; commands receive an acknowledgment or reason.
     const isCommand=/^(?:TRIP\d+\s+)?(?:ACCEPT|START|DELAY|ARRIVED|DELIVERED|PICKED UP|IN TRANSIT|DELAYED)\b/i.test(body);
     const reply=isCommand?result.reply:'Message received by dispatch. For trip updates send your trip code followed by ACCEPT, START, DELAY, ARRIVED, or DELIVERED.';
     await c.query('UPDATE sms_messages SET trip_id=?,status=? WHERE id=?',[result.tripId||tripId,result.accepted?'Status updated: '+result.status:isCommand?'Status update rejected':'Received',inserted.insertId]);
     await queueReply(c,result.tripId||tripId,driverId,from,reply);
    }
   }
   const location=body.match(/^LOCATION\s+(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/i);
   if(inserted.affectedRows && driverId && /^LOCATION\b/i.test(body)) {
    const lat=Number(location?.[1]),lng=Number(location?.[2]);
    const valid=tripId&&location&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180;
    if(valid) await c.query('UPDATE drivers SET latitude=?,longitude=?,location_updated_at=NOW() WHERE id=?',[lat,lng,driverId]);
    await queueReply(c,tripId,driverId,from,valid?'Location received.':'Location rejected. During an active trip, send LOCATION latitude, longitude with valid coordinates.');
   }
  });
  flushSms().catch(e=>console.error('SMS outbox:',e.message));
 } else if(['sms:sent','sms:delivered','sms:failed'].includes(event) && payload?.messageId) {
  const status=event==='sms:sent'?'Sent':event==='sms:delivered'?'Delivered':'Failed';
  await pool.query("UPDATE sms_messages SET status=? WHERE external_id=? AND direction='Outgoing' AND (status<>'Delivered' OR ?='Delivered') AND (?<>'Sent' OR status<>'Failed')",[status,`out:${payload.messageId}`,status,status]);
 }
 res.sendStatus(204);
}));
const scrypt = promisify(crypto.scrypt);
const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex');
const cookieOptions = { httpOnly:true, sameSite:process.env.COOKIE_SAME_SITE || 'strict', secure:process.env.COOKIE_SECURE === 'true', path:'/', maxAge:7*24*60*60*1000 };
const getToken = req => (req.headers.cookie || '').split(';').map(x=>x.trim()).find(x=>x.startsWith('kargalink_session='))?.slice('kargalink_session='.length);
const createSession = async (res,user) => { const token=crypto.randomBytes(32).toString('hex'); await pool.query('INSERT INTO user_sessions (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(NOW(), INTERVAL 7 DAY))',[user.id,tokenHash(token)]); res.cookie('kargalink_session',token,cookieOptions); res.json({user:{id:user.id,name:user.name,email:user.email,role:user.role}}); };
const vehicleDetails = body => {
 const vehicleType=typeof body.vehicleType==='string'?body.vehicleType.trim():'';
 const vehicleModel=typeof body.vehicleModel==='string'?body.vehicleModel.trim():'';
 const vehiclePlate=typeof body.vehiclePlate==='string'?body.vehiclePlate.trim():'';
 if(!vehicleType || vehicleType.length>50 || !vehicleModel || vehicleModel.length>100 || !vehiclePlate || vehiclePlate.length>30) throw fail(400,'Enter your vehicle type, model, and plate number.');
 return {vehicleType,vehicleModel,vehiclePlate};
};
const selfieImage = value => {
 if(typeof value!=='string') throw fail(400,'Please add a selfie image.');
 const match=value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/); if(!match) throw fail(400,'Choose a JPEG, PNG, or WebP selfie.');
 const image=Buffer.from(match[2],'base64'); if(!image.length || image.length>2*1024*1024 || image.toString('base64')!==match[2]) throw fail(400,'Choose a selfie image no larger than 2 MB.');
 const type=match[1]; const valid=type==='jpeg'?image.length>=3&&image[0]===255&&image[1]===216&&image[2]===255:type==='png'?image.length>=8&&image.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):image.length>=12&&image.toString('ascii',0,4)==='RIFF'&&image.toString('ascii',8,12)==='WEBP';
 if(!valid) throw fail(400,'Choose a valid JPEG, PNG, or WebP selfie.'); return {image,mime:'image/'+type};
};
const saveSelfie=async (c,driverId,selfie)=>{
 await c.query('INSERT INTO driver_selfies (driver_id,mime,image) VALUES (?,?,?) ON DUPLICATE KEY UPDATE mime=VALUES(mime),image=VALUES(image)',[driverId,selfie.mime,Buffer.alloc(0)]);
 await c.query('DELETE FROM driver_selfie_chunks WHERE driver_id=?',[driverId]);
 for(let offset=0,sequence=0;offset<selfie.image.length;offset+=128*1024,sequence++) await c.query('INSERT INTO driver_selfie_chunks (driver_id,sequence,image) VALUES (?,?,?)',[driverId,sequence,selfie.image.subarray(offset,offset+128*1024)]);
};
app.post('/api/auth/register', route(async (req,res)=>{
 const name=typeof req.body.name==='string'?req.body.name.trim():''; const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():''; const password=req.body.password;
 if(!name || name.length>100 || email.length>190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password!=='string' || password.length<8 || password.length>128) throw fail(400,'Enter a name, valid email, and a password of 8?128 characters.');
 const {vehicleType,vehicleModel,vehiclePlate}=vehicleDetails(req.body); const {phone,secondaryPhone}=contactNumbers(req.body); const selfie=selfieImage(req.body.selfie);
 const salt=crypto.randomBytes(16).toString('hex'); const hash=(await scrypt(password,salt,64)).toString('hex');
 try { const id=await transaction(async c=>{ const [result]=await c.query("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,'driver')",[name,email,`${salt}:${hash}`]); const [driver]=await c.query('INSERT INTO drivers (name,phone,secondary_phone,user_id,vehicle_type,vehicle_model,vehicle_plate) VALUES (?, ?, ?, ?, ?, ?, ?)',[name,phone,secondaryPhone,result.insertId,vehicleType,vehicleModel,vehiclePlate]); await saveSelfie(c,driver.insertId,selfie); return result.insertId; }); await createSession(res,{id,name,email,role:'driver'}); } catch(e) { if(e.code==='ER_DUP_ENTRY') throw fail(409,'An account with this email already exists.'); throw e; }
}));
app.post('/api/auth/login', route(async (req,res)=>{
 const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():''; const password=req.body.password;
 if(typeof password!=='string' || password.length>128 || email.length>190) throw fail(401,'Invalid email or password.');
 const [[user]]=await pool.query('SELECT * FROM users WHERE email=?',[email]); const [salt,stored]=(user?.password_hash || '00000000000000000000000000000000:'+ '0'.repeat(128)).split(':'); const hash=await scrypt(password,salt,64); if(!user || !crypto.timingSafeEqual(hash,Buffer.from(stored,'hex'))) throw fail(401,'Invalid email or password.'); await createSession(res,user);
}));
app.use('/api', route(async (req,res,next)=>{ const token=getToken(req); if(!token || !/^[a-f0-9]{64}$/.test(token)) throw fail(401,'Please sign in to continue.'); const [[user]]=await pool.query('SELECT u.id,u.name,u.email,u.role FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>NOW()',[tokenHash(token)]); if(!user) throw fail(401,'Your session has expired. Please sign in again.'); req.user=user; req.sessionToken=token; next(); }));
app.use('/api', route(async (req,_res,next)=>{ if(req.user.role==='driver' && !['GET','HEAD','OPTIONS'].includes(req.method) && !(req.method==='PUT'&&req.path==='/driver/profile') && !(req.method==='POST'&&req.path==='/auth/logout')) { const [[driver]]=await pool.query('SELECT EXISTS(SELECT 1 FROM driver_selfies s WHERE s.driver_id=d.id) has_selfie FROM drivers d WHERE d.user_id=?',[req.user.id]); if(driver && !driver.has_selfie) throw fail(403,'Please add a selfie in your driver profile before continuing.'); } next(); }));
app.get('/api/auth/me', (req,res)=>res.json({user:req.user}));
app.post('/api/admin/dispatchers', route(async (req,res)=>{
 if(req.user.role!=='admin') throw fail(403,'Only an admin can create dispatcher accounts.');
 const name=typeof req.body.name==='string'?req.body.name.trim():''; const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():''; const password=req.body.password;
 if(!name || name.length>100 || email.length>190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password!=='string' || password.length<8 || password.length>128) throw fail(400,'Enter a name, valid email, and a password of 8-128 characters.');
 const salt=crypto.randomBytes(16).toString('hex'); const hash=(await scrypt(password,salt,64)).toString('hex');
 try { const [result]=await pool.query("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,'dispatcher')",[name,email,salt+':'+hash]); res.status(201).json({user:{id:result.insertId,name,email,role:'dispatcher'}}); } catch(e) { if(e.code==='ER_DUP_ENTRY') throw fail(409,'An account with this email already exists.'); throw e; }
}));
app.post('/api/auth/logout', route(async (req,res)=>{ await pool.query('DELETE FROM user_sessions WHERE token_hash=?',[tokenHash(req.sessionToken)]); res.clearCookie('kargalink_session',{httpOnly:true,sameSite:cookieOptions.sameSite,secure:cookieOptions.secure,path:'/'}); res.json({ok:true}); }));
const staffOnly = (req,res,next) => { if(!['admin','dispatcher'].includes(req.user.role)) return next(fail(403,'Only staff can perform this action.')); next(); };
const recordsOnly = (req,_res,next) => ['admin','dispatcher','office_staff'].includes(req.user.role) ? next() : next(fail(403,'This account cannot access these records.'));
registerBilling(app,{pool,route,transaction});
registerWorkflow(app,{pool,route,transaction,staffOnly,recordsOnly});
const tripJoins = 'FROM trips t LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN trucks v ON v.id=t.truck_id';
const tripQuery = `SELECT t.*, d.name driver_name, d.phone driver_phone, d.secondary_phone driver_secondary_phone, d.vehicle_type driver_vehicle_type, d.latitude driver_latitude, d.longitude driver_longitude, d.location_updated_at driver_location_updated_at, v.plate truck_plate, v.model truck_model,v.vehicle_size,v.vehicle_type ${tripJoins}`;
const tripHistoryQuery = `SELECT t.id,t.code,t.pickup,t.destination,t.cargo,t.status,t.created_at,t.deadline,t.booking_number,t.trip_ticket,t.customer_name,t.caller_name,t.scheduled_at,d.name driver_name,v.plate truck_plate,v.vehicle_size,v.vehicle_type ${tripJoins}`;
app.get('/api/trips', recordsOnly, route(async (_req,res)=>{
 const [trips]=await pool.query(`${tripHistoryQuery} WHERE t.is_sample=FALSE ORDER BY t.created_at DESC,t.id DESC`);
 res.json({trips});
}));
app.get('/api/trips/:id', route(async (req,res)=>{
 const query=req.user.role==='office_staff'?tripHistoryQuery:tripQuery;
 const [[trip]]=await pool.query(`${query} WHERE t.id=? AND t.is_sample=FALSE`,[req.params.id]);
 if(!trip) throw fail(404,'Trip not found');
 if(req.user.role==='driver') {
  const [[driver]]=await pool.query('SELECT id FROM drivers WHERE user_id=?',[req.user.id]);
  if(!driver || trip.driver_id!==driver.id) throw fail(404,'Trip not found');
 }
 const [history]=await pool.query('SELECT * FROM trip_history WHERE trip_id=? ORDER BY id DESC',[trip.id]);
 const smsGatewayPhone=req.user.role==='driver'?phoneNumber(process.env.SMS_GATEWAY_PHONE):undefined;
 res.json({trip,history,smsGatewayPhone});
}));
app.use('/api', (req,_res,next)=>req.user.role==='office_staff' ? next(fail(403,'Office staff can access billing, trip history, SMS history, and delivery reports.')) : next());
const adminOnly = (req,res,next) => req.user.role==='admin' ? next() : next(fail(403,'Only an admin can manage users.'));
const userDetails = (body, requirePassword) => {
 const name=typeof body.name==='string'?body.name.trim():'';
 const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
 const password=body.password;
 if(!name || name.length>100 || email.length>190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (requirePassword && !password) || (password!==undefined && password!=='' && (typeof password!=='string' || password.length<8 || password.length>128))) throw fail(400,'Enter a name, valid email, and a password of 8-128 characters.');
 return {name,email,password};
};
const hashPassword = async password => { const salt=crypto.randomBytes(16).toString('hex'); return salt+':'+(await scrypt(password,salt,64)).toString('hex'); };
app.get('/api/admin/users', adminOnly, route(async (_req,res)=>{
 const [users]=await pool.query("SELECT id,name,email,role,created_at FROM users WHERE role IN ('driver','dispatcher','office_staff') ORDER BY name,id"); res.json({users});
}));
app.post('/api/admin/users', adminOnly, route(async (req,res)=>{
 const {name,email,password}=userDetails(req.body,true); const role=req.body.role;
 if(!['driver','dispatcher','office_staff'].includes(role)) throw fail(400,'Select driver, dispatcher, or office staff.');
 const hash=await hashPassword(password);
 try { const id=await transaction(async c=>{ const [result]=await c.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',[name,email,hash,role]); if(role==='driver') await c.query('INSERT INTO drivers (name,phone,user_id) VALUES (?, ?, ?)',[name,'',result.insertId]); return result.insertId; }); res.status(201).json({user:{id,name,email,role}}); }
 catch(e) { if(e.code==='ER_DUP_ENTRY') throw fail(409,'An account with this email already exists.'); throw e; }
}));
app.put('/api/admin/users/:id', adminOnly, route(async (req,res)=>{
 const {name,email,password}=userDetails(req.body,false); const hash=password?await hashPassword(password):null;
 try { await transaction(async c=>{ const [[user]]=await c.query("SELECT id FROM users WHERE id=? AND role IN ('driver','dispatcher','office_staff') FOR UPDATE",[req.params.id]); if(!user) throw fail(404,'User not found.');
 await c.query('UPDATE users SET name=?,email=? WHERE id=?',[name,email,user.id]); await c.query('UPDATE drivers SET name=? WHERE user_id=?',[name,user.id]);
 if(hash) { await c.query('UPDATE users SET password_hash=? WHERE id=?',[hash,user.id]); await c.query('DELETE FROM user_sessions WHERE user_id=?',[user.id]); }
 }); res.json({ok:true}); } catch(e) { if(e.code==='ER_DUP_ENTRY') throw fail(409,'An account with this email already exists.'); throw e; }
}));
app.delete('/api/admin/users/:id', adminOnly, route(async (req,res)=>{
 await transaction(async c=>{ const [[user]]=await c.query("SELECT id FROM users WHERE id=? AND role IN ('driver','dispatcher','office_staff') FOR UPDATE",[req.params.id]); if(!user) throw fail(404,'User not found.');
 const [[driver]]=await c.query('SELECT id FROM drivers WHERE user_id=? FOR UPDATE',[user.id]);
 if(driver) { const [[active]]=await c.query("SELECT COUNT(*) count FROM trips WHERE driver_id=? AND status IN ('Assigned','Accepted','In transit','Delayed','Arrived')",[driver.id]); if(active.count) throw fail(409,'This driver has an active trip. Complete it before deleting the account.');
 const [[history]]=await c.query('SELECT (SELECT COUNT(*) FROM trips WHERE driver_id=?) + (SELECT COUNT(*) FROM messages WHERE driver_id=?) + (SELECT COUNT(*) FROM sms_messages WHERE driver_id=?) count',[driver.id,driver.id,driver.id]);
 if(history.count) await c.query('UPDATE drivers SET user_id=NULL WHERE id=?',[driver.id]); else await c.query('DELETE FROM drivers WHERE id=?',[driver.id]); }
 await c.query('DELETE FROM users WHERE id=?',[user.id]); }); res.json({ok:true});
}));
app.put('/api/driver/location', route(async (req,res)=>{
 if(req.user.role!=='driver') throw fail(403,'Only drivers can share their location.');
 const {lat,lng}=req.body;
 if(typeof lat!=='number'||!Number.isFinite(lat)||lat < -90||lat > 90||typeof lng!=='number'||!Number.isFinite(lng)||lng < -180||lng > 180) throw fail(400,'Invalid location.');
 const [result]=await pool.query('UPDATE drivers SET latitude=?,longitude=?,location_updated_at=NOW() WHERE user_id=?',[lat,lng,req.user.id]);
 if(!result.affectedRows) throw fail(404,'Your account is not linked to a driver record.');
 res.json({ok:true});
}));
app.put('/api/driver/profile', route(async (req,res)=>{
 if(req.user.role!=='driver') throw fail(403,'Only drivers can update this profile.');
 const name=typeof req.body.name==='string'?req.body.name.trim():'';
 if(!name || name.length>100) throw fail(400,'Enter your full name.');
 const {vehicleType,vehicleModel,vehiclePlate}=vehicleDetails(req.body); const {phone,secondaryPhone}=contactNumbers(req.body); const selfie=req.body.selfie?selfieImage(req.body.selfie):null;
 await transaction(async c=>{
  const [[driver]]=await c.query('SELECT id FROM drivers WHERE user_id=? FOR UPDATE',[req.user.id]); if(!driver) throw fail(404,'Your account is not linked to a driver record.');
  if(selfie) await saveSelfie(c,driver.id,selfie); else {const [[existing]]=await c.query('SELECT driver_id FROM driver_selfies WHERE driver_id=?',[driver.id]); if(!existing) throw fail(400,'Please add a selfie image.');}
  const [result]=await c.query('UPDATE drivers SET name=?,phone=?,secondary_phone=?,vehicle_type=?,vehicle_model=?,vehicle_plate=? WHERE user_id=?',[name,phone,secondaryPhone,vehicleType,vehicleModel,vehiclePlate,req.user.id]);
  if(!result.affectedRows) throw fail(404,'Your account is not linked to a driver record.');
  await c.query('UPDATE users SET name=? WHERE id=?',[name,req.user.id]);
 });
 res.json({ok:true});
}));
app.get('/api/driver/selfie', route(async (req,res)=>{ if(req.user.role!=='driver') throw fail(403,'Only drivers can view their selfie.'); const [[photo]]=await pool.query('SELECT s.driver_id,s.mime,s.image FROM driver_selfies s JOIN drivers d ON d.id=s.driver_id WHERE d.user_id=?',[req.user.id]); if(!photo) throw fail(404,'Selfie not found.'); const [chunks]=await pool.query('SELECT image FROM driver_selfie_chunks WHERE driver_id=? ORDER BY sequence',[photo.driver_id]); const image=chunks.length?Buffer.concat(chunks.map(chunk=>chunk.image)):photo.image; res.set({'Content-Type':photo.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}).send(image); }));
registerSafety(app,{pool,route,transaction,staffOnly});
registerFleet(app,{pool,route,transaction});
app.get('/api/dashboard', route(async (req,res) => {
 if(req.user.role==='driver') { const [[driver]]=await pool.query('SELECT d.id,d.name,d.phone,d.secondary_phone,d.vehicle_type,d.vehicle_model,d.vehicle_plate, EXISTS(SELECT 1 FROM driver_selfies s WHERE s.driver_id=d.id) has_selfie FROM drivers d WHERE d.user_id=?',[req.user.id]); if(!driver) return res.json({trips:[],drivers:[],trucks:[],messages:[],driverLinked:false}); const [trips]=await pool.query(`${tripQuery} WHERE t.driver_id=? ORDER BY t.created_at DESC, t.id DESC`,[driver.id]); const [messages]=await pool.query('SELECT m.*, d.name driver_name FROM messages m JOIN drivers d ON d.id=m.driver_id WHERE m.driver_id=? ORDER BY m.id DESC LIMIT 100',[driver.id]); return res.json({trips,drivers:[],trucks:[],messages,driverLinked:true,driver}); }
 const [trips] = await pool.query(`${tripQuery} WHERE t.is_sample=FALSE ORDER BY t.created_at DESC, t.id DESC`);
 const [drivers] = await pool.query(`SELECT d.*, fa.truck_id assigned_truck_id, EXISTS(SELECT 1 FROM truck_assignments reserved JOIN trucks rv ON rv.id=reserved.truck_id WHERE rv.plate=d.vehicle_plate AND reserved.driver_id<>d.id AND fa.truck_id IS NULL) vehicle_reserved, COALESCE(fv.plate,d.vehicle_plate) vehicle_plate, COALESCE(fv.model,d.vehicle_model) vehicle_model, CASE WHEN fv.id IS NOT NULL THEN 'Truck' ELSE d.vehicle_type END vehicle_type, COALESCE(a.unavailable,0) unavailable, (d.location_updated_at >= NOW() - INTERVAL 30 MINUTE) location_recent, EXISTS(SELECT 1 FROM trips t LEFT JOIN trucks v ON v.id=t.truck_id WHERE (t.driver_id=d.id OR (v.plate=COALESCE(fv.plate,d.vehicle_plate))) AND t.status IN ('Assigned','Accepted','In transit','Delayed','Arrived')) busy FROM drivers d LEFT JOIN truck_assignments fa ON fa.driver_id=d.id LEFT JOIN trucks fv ON fv.id=fa.truck_id LEFT JOIN driver_availability a ON a.driver_id=d.id LEFT JOIN users u ON u.id=d.user_id WHERE d.user_id IS NULL OR u.role='driver' ORDER BY d.name`);
 const [trucks] = await pool.query(`SELECT v.*, fa.driver_id assigned_driver_id, d.name assigned_driver_name, EXISTS(SELECT 1 FROM trips t WHERE t.truck_id=v.id AND t.status IN ('Assigned','Accepted','In transit','Delayed','Arrived')) busy FROM trucks v LEFT JOIN truck_assignments fa ON fa.truck_id=v.id LEFT JOIN drivers d ON d.id=fa.driver_id ORDER BY v.plate`);
 const [messages] = await pool.query(`SELECT m.*, d.name driver_name, t.code trip_code FROM messages m LEFT JOIN drivers d ON d.id=m.driver_id LEFT JOIN trips t ON t.id=m.trip_id ORDER BY m.id DESC LIMIT 100`);
 let accounts=null; if(req.user.role==='admin') { const [rows]=await pool.query('SELECT role, COUNT(*) count FROM users GROUP BY role'); accounts=Object.fromEntries(rows.map(row=>[row.role,row.count])); }
 res.json({trips,drivers,trucks,messages,accounts});
}));
app.get('/api/trips/:id/messages', route(async (req,res) => {
 const [[trip]]=await pool.query('SELECT id,driver_id FROM trips WHERE id=?',[req.params.id]);
 if(!trip) throw fail(404,'Trip not found');
 if(req.user.role==='driver') { const [[driver]]=await pool.query('SELECT id FROM drivers WHERE user_id=?',[req.user.id]); if(!driver || driver.id!==trip.driver_id) throw fail(404,'Trip not found'); }
 const [messages]=await pool.query("SELECT CONCAT('sms-',LPAD(id,20,'0')) id,trip_id,driver_id,direction,body,status result,created_at,'SMS' source FROM sms_messages WHERE trip_id=? UNION ALL SELECT CONCAT('sim-',LPAD(id,20,'0')) id,trip_id,driver_id,direction,body,result,created_at,'Simulator' source FROM messages WHERE trip_id=? AND driver_id=? ORDER BY created_at ASC,id ASC",[trip.id,trip.id,trip.driver_id]);
 res.json({messages});
}));
app.post('/api/trips/:id/chat', route(async (req,res)=>{
 const isDriver=req.user.role==='driver', {action}=req.body;
 const message=typeof req.body.message==='string'?req.body.message.trim():'';
 if(action!==undefined){
  if(!isDriver) throw fail(403,'Only the assigned driver can send an online trip update.');
  if(!['ACCEPT','START','DELAY','ARRIVED','DELIVERED'].includes(action)) throw fail(400,'Choose a valid trip update.');
 } else if(!message||message.length>500) throw fail(400,'Enter a message of up to 500 characters.');
 await transaction(async c=>{
  const [[trip]]=await c.query('SELECT id,code,driver_id,status FROM trips WHERE id=? FOR UPDATE',[req.params.id]);
  if(!trip?.driver_id) throw fail(404,'Assigned trip not found.');
  if(isDriver){
   const [[driver]]=await c.query('SELECT id FROM drivers WHERE user_id=?',[req.user.id]);
   if(!driver||driver.id!==trip.driver_id) throw fail(404,'Trip not found.');
  }
  if(!['Assigned','Accepted','In transit','Delayed','Arrived'].includes(trip.status)) throw fail(409,'Messages can only be sent while a trip is active.');
  const log=async(direction,body)=>c.query('INSERT INTO sms_messages (trip_id,driver_id,direction,body,status,external_id,phone) VALUES (?,?,?,?,?,?,?)',[trip.id,trip.driver_id,direction,body,'In-app','chat:'+crypto.randomUUID(),'']);
  if(action){
   const command=trip.code+' '+action;
   const result=await applyCommand(c,trip.driver_id,command,'Online update');
   if(!result.accepted) throw fail(409,result.reason+'.');
   await log('Incoming',command);
   await log('Outgoing',result.reply);
  } else await log(isDriver?'Incoming':'Outgoing',message);
 });
 res.status(201).json({ok:true});
}));
app.post('/api/trips/:id/sms', staffOnly, route(async (req,res)=>{
 const body=typeof req.body.message==='string'?req.body.message.trim():''; if(!body || body.length>500) throw fail(400,'Enter a message of up to 500 characters.');
 const [[trip]]=await pool.query(`${tripQuery} WHERE t.id=?`,[req.params.id]); if(!trip || !trip.driver_id) throw fail(404,'Assigned trip not found.');
 if(!['Assigned','Accepted','In transit','Delayed','Arrived'].includes(trip.status)) throw fail(409,'SMS conversations are available while a trip is active.');
 const phone=req.body.contact==='secondary'?phoneNumber(trip.driver_secondary_phone):phoneNumber(trip.driver_phone); if(req.body.contact && !['primary','secondary'].includes(req.body.contact)) throw fail(400,'Select a valid contact number.'); if(!phone) throw fail(400,'The driver must add a valid contact number to their profile.');
 const [[phoneCount]]=await pool.query('SELECT COUNT(*) count FROM drivers WHERE phone=? OR secondary_phone=?',[phone,phone]); if(phoneCount.count!==1) throw fail(409,'This mobile number is shared by multiple drivers. Update the driver profiles before sending SMS.');
 const {SMS_GATEWAY_URL:url,SMS_GATEWAY_USER:user,SMS_GATEWAY_PASSWORD:password}=process.env; if(!url || !user || !password) throw fail(503,'SMS gateway is not configured.');
 const id=crypto.randomUUID(); await pool.query("INSERT INTO sms_messages (trip_id,driver_id,direction,body,status,external_id,phone) VALUES (?,?,?,?,?,?,?)",[trip.id,trip.driver_id,'Outgoing',body,'Submitting',`out:${id}`,phone]);
 let response; try {response=await fetch(url.replace(/\/$/,'')+'/messages',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Basic '+Buffer.from(user+':'+password).toString('base64')},body:JSON.stringify({id,phoneNumbers:[phone],message:body}),signal:AbortSignal.timeout(10000)});} catch(e) {await pool.query('UPDATE sms_messages SET status=? WHERE external_id=?',['Unknown - check gateway',`out:${id}`]); throw fail(502,'Could not confirm whether the gateway accepted the message. Check the gateway before retrying.');}
 if(!response.ok) {await pool.query('UPDATE sms_messages SET status=? WHERE external_id=?',['Failed',`out:${id}`]); throw fail(502,'SMS gateway rejected the message. Check its configuration.');}
 await pool.query("UPDATE sms_messages SET status='Queued' WHERE external_id=? AND status='Submitting'",[`out:${id}`]); res.status(202).json({ok:true});
}));
const tripDetails = body => {
 const {pickup,destination,cargo,deadline,pickupPoint=null,destinationPoint=null} = body;
 const validPoint=p=>p===null || (typeof p==='object' && typeof p.lat==='number' && Number.isFinite(p.lat) && p.lat>=-90 && p.lat<=90 && typeof p.lng==='number' && Number.isFinite(p.lng) && p.lng>=-180 && p.lng<=180);
 if(!validPoint(pickupPoint)||!validPoint(destinationPoint)) throw fail(400,'Invalid map pin coordinates.');
 if (![pickup,destination,cargo].every(x => typeof x === 'string' && x.trim()) || [pickup,destination].some(x=>x.trim().length>200) || cargo.trim().length>2000 || !validLocalMinute(deadline)) throw fail(400,'Please enter valid trip details and a delivery deadline.');
 return [pickup.trim(),destination.trim(),cargo.trim(),deadline.replace('T',' ')+':00',pickupPoint?.lat??null,pickupPoint?.lng??null,destinationPoint?.lat??null,destinationPoint?.lng??null,...tripLogValues(body)];
};
app.put('/api/trips/:id', staffOnly, route(async (req,res) => {
 const values=tripDetails(req.body);
 await transaction(async c=>{const [[trip]]=await c.query('SELECT id,status FROM trips WHERE id=? FOR UPDATE',[req.params.id]); if(!trip) throw fail(404,'Trip not found.'); if(trip.status==='Delivery reported') throw fail(409,'Verify this delivery before changing the trip.'); const [[invoice]]=await c.query('SELECT trip_id id FROM billing_records WHERE trip_id=?',[trip.id]); if(invoice) throw fail(409,'Trips with billing records cannot be edited.'); await c.query('UPDATE trips SET pickup=?,destination=?,cargo=?,deadline=?,pickup_lat=?,pickup_lng=?,destination_lat=?,destination_lng=?,customer_name=COALESCE(?,customer_name),caller_name=COALESCE(?,caller_name),scheduled_at=COALESCE(?,scheduled_at) WHERE id=?',[...values,trip.id]); await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[trip.id,'Trip details updated','Dispatch']);});
 res.json({ok:true});
}));
app.delete('/api/trips/:id', staffOnly, route(async (req,res) => {
 await transaction(async c=>{const [[trip]]=await c.query('SELECT id,status FROM trips WHERE id=? FOR UPDATE',[req.params.id]); if(!trip) throw fail(404,'Trip not found.'); if(trip.status==='Delivery reported') throw fail(409,'Verify this delivery before changing the trip.'); const [[invoice]]=await c.query('SELECT trip_id id FROM billing_records WHERE trip_id=?',[trip.id]); if(invoice) throw fail(409,'Trips with billing records cannot be deleted.'); const [[report]]=await c.query('SELECT id FROM trip_reports WHERE trip_id=? LIMIT 1',[trip.id]); if(report) throw fail(409,'Trips with incident or damage reports must be retained.'); await c.query('UPDATE messages SET trip_id=NULL WHERE trip_id=?',[trip.id]); await c.query('UPDATE sms_messages SET trip_id=NULL WHERE trip_id=?',[trip.id]); await c.query('DELETE FROM trip_history WHERE trip_id=?',[trip.id]); await c.query('DELETE FROM trips WHERE id=?',[trip.id]);});
 res.json({ok:true});
}));
app.post('/api/trips', staffOnly, route(async (req,res) => {
 const values=tripDetails(req.body);
 const trip=await transaction(async c=>{
  const [result]=await c.query('INSERT INTO trips (pickup,destination,cargo,deadline,pickup_lat,pickup_lng,destination_lat,destination_lng,customer_name,caller_name,scheduled_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',values);
  const id=result.insertId;
  const code=`TRIP${100+id}`;
  const number=String(id).padStart(6,'0');
  const bookingNumber=`BK-${number}`,tripTicket=`TT-${number}`;
  await c.query('UPDATE trips SET code=?,booking_number=?,trip_ticket=? WHERE id=?',[code,bookingNumber,tripTicket,id]);
  await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[id,'Trip created and added to queue','Dispatch']);
  return {id,bookingNumber,tripTicket};
 });
 res.status(201).json(trip);
}));
app.post('/api/trips/:id/assign', staffOnly, route(async (req,res) => {
 const {driverId}=req.body; if(!Number.isInteger(Number(driverId)) || Number(driverId)<=0) throw fail(400,'Select a driver.');
 await transaction(async c => { const [[t]]=await c.query('SELECT * FROM trips WHERE id=? FOR UPDATE',[req.params.id]); if(!t) throw fail(404,'Trip not found'); if(t.status!=='Queued') throw fail(409,'Only queued trips can be assigned.');
 const [[d]]=await c.query('SELECT * FROM drivers WHERE id=? FOR UPDATE',[driverId]); if(!d) throw fail(400,'Driver not found.');
 const [[availability]]=await c.query('SELECT unavailable FROM driver_availability WHERE driver_id=?',[d.id]); if(availability?.unavailable) throw fail(409,'This driver is manually unavailable.');
 const [[standing]]=await c.query('SELECT truck_id FROM truck_assignments WHERE driver_id=? FOR UPDATE',[d.id]);
 let v;
 if(standing) { [[v]]=await c.query('SELECT * FROM trucks WHERE id=? FOR UPDATE',[standing.truck_id]); }
 else {
  if(!d.vehicle_type?.trim() || !d.vehicle_model?.trim() || !d.vehicle_plate?.trim()) throw fail(400,'Assign a truck to this rider or complete their vehicle details first.');
  await c.query('INSERT INTO trucks (plate,model,vehicle_type) VALUES (?,?,?) ON DUPLICATE KEY UPDATE id=id',[d.vehicle_plate.trim(),d.vehicle_model.trim(),d.vehicle_type.trim()]);
  [[v]]=await c.query('SELECT * FROM trucks WHERE plate=? FOR UPDATE',[d.vehicle_plate.trim()]);
 }
 const [[reserved]]=await c.query('SELECT driver_id FROM truck_assignments WHERE truck_id=? FOR UPDATE',[v.id]);
 if(reserved && reserved.driver_id!==d.id) throw fail(409,'This truck is assigned to another rider.');
 const [[busy]]=await c.query("SELECT COUNT(*) count FROM trips WHERE status IN ('Assigned','Accepted','In transit','Delayed','Arrived') AND (driver_id=? OR truck_id=?)",[driverId,v.id]); if(busy.count) throw fail(409,'This driver or vehicle is already assigned to an active trip.');
 await c.query("UPDATE trips SET driver_id=?, truck_id=?, status='Assigned' WHERE id=?",[driverId,v.id,t.id]); await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[t.id,`Assigned to ${d.name} - ${v.plate}`,'Dispatch']); await c.query('INSERT INTO messages (trip_id,driver_id,direction,body,result) VALUES (?,?,?,?,?)',[t.id,d.id,'Outgoing',`Assignment: ${t.code}. Pick up at ${t.pickup} and deliver to ${t.destination}. Vehicle: ${v.plate}.`,'Assignment notice']); }); res.json({ok:true});
}));
app.post('/api/messages', route(async (req,res) => {
 const tripId=req.body.tripId===undefined?null:Number(req.body.tripId);
 if(req.body.tripId!==undefined&&(!Number.isSafeInteger(tripId)||tripId<=0)) throw fail(400,'Select a valid trip.');
 const isDriver=req.user.role==='driver';
 let driverId=Number(req.body.driverId);
 if(isDriver) {
  const [[driver]]=await pool.query('SELECT id FROM drivers WHERE user_id=?',[req.user.id]);
  if(!driver) throw fail(403,'Your account is not linked to a driver record.');
  driverId=driver.id;
 }
 const body=typeof req.body.message==='string'?req.body.message.trim():'';
 if((tripId===null&&!driverId)||!body||body.length>500) throw fail(400,'Select a trip or driver and enter a message of up to 500 characters.');
 const result=await transaction(async c=>{
  let reason='';
  if(tripId!==null) {
   const [[trip]]=await c.query('SELECT code,driver_id FROM trips WHERE id=? FOR UPDATE',[tripId]);
   if(!trip?.driver_id||(isDriver&&trip.driver_id!==driverId)) throw fail(404,'Assigned trip not found.');
   driverId=trip.driver_id;
   const code=body.match(commandPattern)?.[1];
   if(code&&code.toUpperCase()!==trip.code?.toUpperCase()) reason='Use the selected trip code '+trip.code;
  } else {
   const [[driver]]=await c.query('SELECT id FROM drivers WHERE id=?',[driverId]);
   if(!driver) throw fail(400,'Driver not found.');
  }
  const result=reason?{accepted:false,reason,status:'',reply:'Update rejected: '+reason+'.'}:await applyCommand(c,driverId,body,'Simulated SMS');
  const conversationId=tripId??result.tripId;
  await c.query('INSERT INTO messages (trip_id,driver_id,direction,body,result) VALUES (?,?,?,?,?)',[conversationId,driverId,'Incoming',body,result.accepted?'Accepted':result.reason]);
  await c.query('INSERT INTO messages (trip_id,driver_id,direction,body,result) VALUES (?,?,?,?,?)',[conversationId,driverId,'Outgoing',result.reply,result.accepted?'Acknowledgment':'Rejection']);
  return {...result,tripId:conversationId};
 }); res.json(result);
}));
app.use('/api', (_req,res)=>res.status(404).json({error:'Not found'}));
const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist'); app.use(express.static(dist)); app.get('*',(_req,res)=>res.sendFile(path.join(dist,'index.html')));
app.use((err,_req,res,_next)=>{ console.error(err.message); res.status(err.status || 500).json({error:err.status ? err.message : 'Server error. Check the database connection and server logs.'}); });
const smsTimer=setInterval(()=>flushSms().catch(e=>console.error('SMS outbox:',e.message)),5000); smsTimer.unref();
ensureDefaultAccounts(pool).then(()=>app.listen(Number(process.env.PORT || 3001),()=>console.log(`Ehncor API running on port ${process.env.PORT || 3001}`))).catch(err=>{console.error('Cannot initialize default accounts:',err.message);process.exitCode=1;pool.end();});

