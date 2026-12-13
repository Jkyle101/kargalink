const fail=(status,message)=>Object.assign(new Error(message),{status});
export function evidenceImage(value) {
 const match=typeof value==='string'&&value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!match) throw fail(400,'Evidence must be a JPEG, PNG, or WebP image.');
 const image=Buffer.from(match[2],'base64'),type=match[1];
 const valid=type==='jpeg'?image.length>=3&&image[0]===255&&image[1]===216&&image[2]===255:type==='png'?image.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):image.length>=12&&image.toString('ascii',0,4)==='RIFF'&&image.toString('ascii',8,12)==='WEBP';
 if(!valid||image.length>250*1024||image.toString('base64')!==match[2]) throw fail(400,'Choose a valid evidence image no larger than 250 KB.');
 return {image,mime:'image/'+type};
}
export function reportDetails(body) {
 const {kind,severity,location,description,cargoAffected='',evidence=[]}=body;
 if(!['Breakdown','Accident','Incident','Cargo damage'].includes(kind)||!['Low','Medium','High','Critical'].includes(severity)) throw fail(400,'Select a report type and severity.');
 if(typeof location!=='string'||!location.trim()||location.trim().length>200||typeof description!=='string'||!description.trim()||description.trim().length>4000||typeof cargoAffected!=='string'||cargoAffected.trim().length>500||(kind==='Cargo damage'&&!cargoAffected.trim())) throw fail(400,'Enter a location, description (up to 4000 characters), and affected cargo for damage reports.');
 if(!Array.isArray(evidence)||evidence.length>2) throw fail(400,'Attach at most two evidence images.');
 return {kind,severity,location:location.trim(),description:description.trim(),cargoAffected:cargoAffected.trim(),evidence:evidence.map(evidenceImage)};
}
export async function monitoring(pool,driverId=null) {
 // Use the database clock: DATETIME deadlines and NOW() share the same time basis.
 const [trips]=await pool.query(`SELECT t.id,t.code,t.status,t.driver_id,t.deadline,
 CASE WHEN t.deadline<NOW() THEN 'Overdue' WHEN t.status='Delayed' OR t.deadline<=DATE_ADD(NOW(),INTERVAL 60 MINUTE) THEN 'At risk' ELSE 'On schedule' END delivery_risk,
 (SELECT MAX(h.created_at) FROM trip_history h WHERE h.trip_id=t.id AND h.event LIKE 'Assigned to %') assigned_at,
 (t.status='Assigned' AND COALESCE((SELECT MAX(h.created_at) FROM trip_history h WHERE h.trip_id=t.id AND h.event LIKE 'Assigned to %'),t.created_at)<=DATE_SUB(NOW(),INTERVAL 15 MINUTE)) assignment_unanswered
 FROM trips t WHERE t.status IN ('Queued','Assigned','Accepted','In transit','Delayed','Arrived') AND (? IS NULL OR t.driver_id=?) ORDER BY t.deadline`,[driverId,driverId]);
 const [drivers]=await pool.query(`SELECT d.id,d.name,d.latitude,d.longitude,d.location_updated_at,COALESCE(a.unavailable,0) unavailable,
 CASE WHEN EXISTS(SELECT 1 FROM trips t WHERE t.driver_id=d.id AND t.status IN ('Assigned','Accepted','In transit','Delayed','Arrived')) THEN 'On trip' WHEN a.unavailable=1 THEN 'Unavailable' ELSE 'Available' END availability,
 (SELECT MAX(s.created_at) FROM sms_messages s WHERE s.driver_id=d.id AND s.direction='Incoming' AND s.external_id LIKE 'in:%') last_sms_at,
 (SELECT MAX(s.created_at) FROM sms_messages s WHERE s.driver_id=d.id AND s.direction='Incoming' AND s.status='In-app') last_app_at,
 (SELECT MAX(m.created_at) FROM messages m WHERE m.driver_id=d.id AND m.direction='Incoming') last_simulator_at
 FROM drivers d LEFT JOIN driver_availability a ON a.driver_id=d.id WHERE (? IS NULL OR d.id=?) ORDER BY d.name`,[driverId,driverId]);
 return {trips,drivers,thresholds:{advanceMinutes:60,assignmentMinutes:15}};
}
export function registerSafety(app,{pool,route,transaction,staffOnly}) {
 const ownDriver=async(req,c=pool)=>{
  if(req.user.role!=='driver') return null;
  const [[driver]]=await c.query('SELECT id FROM drivers WHERE user_id=?',[req.user.id]);
  if(!driver) throw fail(403,'Driver account is not linked.');
  return driver.id;
 };
 const accessTrip=async(req,c=pool,lock=false)=>{
  const [[trip]]=await c.query('SELECT id,driver_id,status FROM trips WHERE id=?'+(lock?' FOR UPDATE':''),[req.params.id]);
  const driverId=await ownDriver(req,c);
  if(!trip||(driverId!==null&&trip.driver_id!==driverId)) throw fail(404,'Trip not found.');
  return trip;
 };
 app.get('/api/operations',route(async(req,res)=>{
  const driverId=await ownDriver(req);
  const data=await monitoring(pool,driverId);
  const [reports]=await pool.query(`SELECT r.*,t.code trip_code,u.name reporter_name,v.name resolver_name FROM trip_reports r JOIN trips t ON t.id=r.trip_id LEFT JOIN users u ON u.id=r.reported_by LEFT JOIN users v ON v.id=r.resolved_by WHERE (? IS NULL OR t.driver_id=?) ORDER BY r.id DESC`,[driverId,driverId]);
  res.json({...data,reports});
 }));
 app.put('/api/drivers/:id/availability',route(async(req,res)=>{
  if(typeof req.body.unavailable!=='boolean') throw fail(400,'Select available or unavailable.');
  const own=await ownDriver(req);
  if(own!==null&&String(own)!==req.params.id) throw fail(403,'You can only change your own availability.');
  await transaction(async c=>{
   // Same driver lock as assignment: an unavailable driver cannot slip into an assignment.
   const [[driver]]=await c.query('SELECT id FROM drivers WHERE id=? FOR UPDATE',[req.params.id]);
   if(!driver) throw fail(404,'Driver not found.');
   await c.query('INSERT INTO driver_availability (driver_id,unavailable,updated_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE unavailable=VALUES(unavailable),updated_by=VALUES(updated_by)',[driver.id,req.body.unavailable,req.user.id]);
  });
  res.json({ok:true});
 }));
 app.post('/api/trips/:id/reports',route(async(req,res)=>{
  const details=reportDetails(req.body);
  const id=await transaction(async c=>{
   const trip=await accessTrip(req,c,true);
   if(!trip.driver_id) throw fail(409,'Assign a driver before recording a trip report.');
   const [r]=await c.query('INSERT INTO trip_reports (trip_id,kind,severity,location,description,cargo_affected,reported_by) VALUES (?,?,?,?,?,?,?)',[trip.id,details.kind,details.severity,details.location,details.description,details.cargoAffected,req.user.id]);
   for(const evidence of details.evidence) await c.query('INSERT INTO trip_report_evidence (report_id,mime,image) VALUES (?,?,?)',[r.insertId,evidence.mime,evidence.image]);
   await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[trip.id,`${details.kind} report #${r.insertId} (${details.severity})`,req.user.role==='driver'?'Driver report':'Dispatch']);
   return r.insertId;
  });
  res.status(201).json({id});
 }));
 app.get('/api/trips/:id/reports',route(async(req,res)=>{
  const trip=await accessTrip(req);
  const [reports]=await pool.query('SELECT r.*,u.name reporter_name,v.name resolver_name FROM trip_reports r LEFT JOIN users u ON u.id=r.reported_by LEFT JOIN users v ON v.id=r.resolved_by WHERE r.trip_id=? ORDER BY r.id DESC',[trip.id]);
  const [evidence]=await pool.query('SELECT e.id,e.report_id FROM trip_report_evidence e JOIN trip_reports r ON r.id=e.report_id WHERE r.trip_id=?',[trip.id]);
  res.json({reports:reports.map(r=>({...r,evidence:evidence.filter(e=>e.report_id===r.id)}))});
 }));
 app.get('/api/report-evidence/:id',route(async(req,res)=>{
  const driverId=await ownDriver(req);
  const [[e]]=await pool.query('SELECT e.mime,e.image FROM trip_report_evidence e JOIN trip_reports r ON r.id=e.report_id JOIN trips t ON t.id=r.trip_id WHERE e.id=? AND (? IS NULL OR t.driver_id=?)',[req.params.id,driverId,driverId]);
  if(!e) throw fail(404,'Evidence not found.');
  // JSON keeps evidence behind the same authenticated API helper on separate frontend origins.
  res.set('Cache-Control','private, no-store').json({image:`data:${e.mime};base64,${e.image.toString('base64')}`});
 }));
 app.post('/api/trip-reports/:id/resolve',staffOnly,route(async(req,res)=>{
  const note=typeof req.body.resolution==='string'?req.body.resolution.trim():'';
  if(!note||note.length>1000) throw fail(400,'Enter a resolution of up to 1000 characters.');
  await transaction(async c=>{
   const [[r]]=await c.query('SELECT * FROM trip_reports WHERE id=? FOR UPDATE',[req.params.id]);
   if(!r) throw fail(404,'Report not found.');
   if(r.resolved_at) throw fail(409,'This report is already resolved.');
   await c.query('UPDATE trip_reports SET resolved_by=?,resolved_at=NOW(),resolution=? WHERE id=?',[req.user.id,note,r.id]);
   await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[r.trip_id,`Report #${r.id} resolved`,'Dispatch']);
  });
  res.json({ok:true});
 }));
}
