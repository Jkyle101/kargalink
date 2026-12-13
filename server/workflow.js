import crypto from 'node:crypto';

export const activeStatuses=['Assigned','Accepted','In transit','Delayed','Arrived'];
export const commandPattern=/^(TRIP\d{1,26})\s+(ACCEPT|START|DELAY|ARRIVED|DELIVERED|PICKED UP|IN TRANSIT|DELAYED)$/i;
const fail=(status,message)=>Object.assign(new Error(message),{status});

// Both real SMS and the simulator use the same locked, transactional state machine.
export async function applyCommand(c,driverId,body,source) {
 const match=typeof body==='string'?body.match(commandPattern):null;
 const code=match?.[1];
 let trip;
 if(code) [[trip]]=await c.query('SELECT * FROM trips WHERE code=? FOR UPDATE',[code.toUpperCase()]);
 let reason='',next='',event='';
 const action=match?.[2].toUpperCase();
 if(!match) reason='Use a trip code followed by ACCEPT, START, DELAY, ARRIVED, or DELIVERED';
 else if(!trip) reason='Unknown trip code; check your Trip ID';
 else if(trip.driver_id!==driverId) reason='This trip is assigned to another driver';
 else if(action==='ACCEPT'&&trip.status==='Assigned') {next='Accepted';event='Driver accepted trip'}
 else if(['START','PICKED UP'].includes(action)&&['Assigned','Accepted'].includes(trip.status)) {next='In transit';event='Cargo picked up'}
 else if(['START','IN TRANSIT'].includes(action)&&trip.status==='Delayed') {next='In transit';event='Trip resumed'}
 else if(['DELAY','DELAYED'].includes(action)&&trip.status==='In transit') {next='Delayed';event='Trip marked delayed'}
 else if(action==='ARRIVED'&&['In transit','Delayed'].includes(trip.status)) {next='Arrived';event='Driver arrived'}
 else if(action==='DELIVERED'&&['In transit','Delayed','Arrived'].includes(trip.status)) {next='Delivery reported';event='Delivery reported; awaiting dispatcher verification'}
 else reason=`Update not allowed while trip is ${trip.status}`;
 if(next) {
  await c.query('UPDATE trips SET status=? WHERE id=?',[next,trip.id]);
  await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[trip.id,event,source]);
 }
 const ownTrip=trip?.driver_id===driverId?trip:null;
 return {accepted:!reason,reason,status:next,tripId:ownTrip?.id||null,reply:reason?`Update rejected: ${reason}.`:`${trip.code}: ${next==='Delivery reported'?'Delivery received. Awaiting dispatcher verification.':'Status updated to '+next+'.'}`};
}

// Pending rows are a durable outbox. Claim once; never blindly retry an uncertain send.
export function createSmsWorker(pool) {
 let running=false;
 return async function flush() {
  if(running) return;
  const {SMS_GATEWAY_URL:url,SMS_GATEWAY_USER:user,SMS_GATEWAY_PASSWORD:password}=process.env;
  if(!url||!user||!password) return;
  running=true;
  try {
   const [rows]=await pool.query("SELECT * FROM sms_messages WHERE direction='Outgoing' AND status='Pending' ORDER BY id LIMIT 20");
   for(const row of rows) {
    const [claim]=await pool.query("UPDATE sms_messages SET status='Submitting' WHERE id=? AND status='Pending'",[row.id]);
    if(!claim.affectedRows) continue;
    let status;
    try {
     const response=await fetch(url.replace(/\/$/,'')+'/messages',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Basic '+Buffer.from(user+':'+password).toString('base64')},body:JSON.stringify({id:row.external_id.slice(4),phoneNumbers:[row.phone],message:row.body}),signal:AbortSignal.timeout(10000)});
     status=response.ok?'Queued':'Failed';
    } catch {status='Unknown - check gateway'}
    await pool.query("UPDATE sms_messages SET status=? WHERE id=? AND status='Submitting'",[status,row.id]);
   }
  } finally {running=false}
 };
}

export async function queueReply(c,tripId,driverId,phone,body) {
 await c.query('INSERT INTO sms_messages (trip_id,driver_id,direction,body,status,external_id,phone) VALUES (?,?,?,?,?,?,?)',[tripId,driverId,'Outgoing',body,'Pending','out:'+crypto.randomUUID(),phone]);
}

function historyPage(value) {
 const page=Math.floor(Number(value));
 return Number.isSafeInteger(page)&&page>0&&page<=Math.floor(Number.MAX_SAFE_INTEGER/100)?page:1;
}

export function registerWorkflow(app,{pool,route,transaction,staffOnly,recordsOnly}) {
 app.post('/api/trips/:id/verify-delivery',staffOnly,route(async(req,res)=>{
  await transaction(async c=>{
   const [[trip]]=await c.query('SELECT * FROM trips WHERE id=? FOR UPDATE',[req.params.id]);
   if(!trip) throw fail(404,'Trip not found.');
   const [[verified]]=await c.query('SELECT trip_id FROM delivery_verifications WHERE trip_id=?',[trip.id]);
   if(verified) return;
   if(trip.status!=='Delivery reported') throw fail(409,'A driver must report delivery before verification.');
   await c.query('INSERT INTO delivery_verifications (trip_id,verified_by) VALUES (?,?)',[trip.id,req.user.id]);
   await c.query('INSERT INTO billing_records (trip_id) VALUES (?)',[trip.id]);
   await c.query("UPDATE trips SET status='Delivered' WHERE id=?",[trip.id]);
   await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[trip.id,'Delivery completed','Dispatcher verification']);
  });
  res.json({ok:true});
 }));
 app.get('/api/sms/history/conversations',recordsOnly,route(async(req,res)=>{
  const page=historyPage(req.query.page),pageSize=20;
  const [conversations]=await pool.query(`SELECT recent.trip_id,recent.message_count,t.code trip_code,t.pickup,t.destination,
   d.name driver_name,s.created_at last_message_at
   FROM (SELECT trip_id,COUNT(*) message_count,MAX(id) last_message_id FROM sms_messages
    GROUP BY trip_id ORDER BY last_message_id DESC LIMIT ? OFFSET ?) recent
   JOIN sms_messages s ON s.id=recent.last_message_id
   LEFT JOIN trips t ON t.id=recent.trip_id LEFT JOIN drivers d ON d.id=s.driver_id
   ORDER BY recent.last_message_id DESC`,[pageSize+1,(page-1)*pageSize]);
  res.json({conversations:conversations.slice(0,pageSize),page,hasNext:conversations.length>pageSize});
 }));
 app.get('/api/sms/history',recordsOnly,route(async(req,res)=>{
  const page=historyPage(req.query.page);
  const {tripId}=req.query;
  let filter='',params=[];
  if(tripId==='unmatched') {
   filter='WHERE s.trip_id IS NULL';
  } else if(tripId!==undefined) {
   if(typeof tripId!=='string'||!/^\d{1,10}$/.test(tripId)||Number(tripId)<1||Number(tripId)>2147483647) throw fail(400,'Invalid trip ID.');
   filter='WHERE s.trip_id=?';
   params=[Number(tripId)];
  }
  const pageSize=filter?20:100;
  const [messages]=await pool.query(`SELECT s.*,t.code trip_code,d.name driver_name FROM sms_messages s
   LEFT JOIN trips t ON t.id=s.trip_id LEFT JOIN drivers d ON d.id=s.driver_id
   ${filter} ORDER BY s.id DESC LIMIT ? OFFSET ?`,[...params,pageSize+1,(page-1)*pageSize]);
  res.json({messages:messages.slice(0,pageSize),page,hasNext:messages.length>pageSize});
 }));
 app.get('/api/reports',recordsOnly,route(async(req,res)=>{
  const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  const {from,to}=req.query;
  if((from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to)) throw fail(400,'Enter a valid date range.');
  const [trips]=await pool.query(`SELECT t.id,t.code,t.status,t.deadline,t.created_at,t.driver_id,d.name driver_name,
   MIN(CASE WHEN h.event='Cargo picked up' THEN h.created_at END) started_at,
   MIN(CASE WHEN h.event='Driver arrived' THEN h.created_at END) arrived_at,
   MIN(CASE WHEN h.event IN ('Delivery completed','Delivery reported; awaiting dispatcher verification') THEN h.created_at END) delivered_at,
   SUM(CASE WHEN h.event='Trip marked delayed' THEN 1 ELSE 0 END) delay_count
   FROM trips t LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN trip_history h ON h.trip_id=t.id
   WHERE t.is_sample=FALSE AND (? IS NULL OR t.created_at>=?) AND (? IS NULL OR t.created_at<DATE_ADD(?, INTERVAL 1 DAY))
   GROUP BY t.id ORDER BY t.created_at DESC,t.id DESC`,[from||null,from||null,to||null,to||null]);
  const measured=trips.filter(t=>t.status==='Delivered'&&t.delivered_at);
  const completed=trips.filter(t=>t.status==='Delivered').length;
  const onTime=measured.filter(t=>t.delivered_at<=t.deadline).length;
  const durations=measured.filter(t=>t.started_at&&t.delivered_at>=t.started_at).map(t=>(Date.parse(t.delivered_at.replace(' ','T'))-Date.parse(t.started_at.replace(' ','T')))/60000);
  res.json({trips,summary:{total:trips.length,completed,awaitingVerification:trips.filter(t=>t.status==='Delivery reported').length,delayedTrips:trips.filter(t=>Number(t.delay_count)>0).length,delayEvents:trips.reduce((n,t)=>n+Number(t.delay_count),0),measuredDeliveries:measured.length,onTime,late:measured.length-onTime,onTimeRate:measured.length?Math.round(onTime/measured.length*1000)/10:null,averageMinutes:durations.length?Math.round(durations.reduce((a,b)=>a+b,0)/durations.length):null}});
 }));
}
