const fail=(status,message)=>Object.assign(new Error(message),{status});
const active="'Assigned','Accepted','In transit','Delayed','Arrived'";
function vehicleDetails(body) {
 return [['model','make and model',100],['vehicleType','type',50],['vehicleSize','size',60]].map(([key,label,limit])=>{
  const value=typeof body[key]==='string'?body[key].trim():'';
  if(!value||value.length>limit) throw fail(400,'Enter a valid vehicle '+label+'.');
  return value;
 });
}

export function registerFleet(app,{pool,route,transaction}) {
 const adminOnly=(req,_res,next)=>next(req.user.role==='admin'?undefined:fail(403,'Only an admin can manage trucks.'));
 app.post('/api/admin/trucks',adminOnly,route(async(req,res)=>{
  const plate=typeof req.body.plate==='string'?req.body.plate.trim().toUpperCase():'';
  if(!plate||plate.length>30) throw fail(400,'Enter a valid plate number.');
  const details=vehicleDetails(req.body);
  try {
   const [r]=await pool.query('INSERT INTO trucks (plate,model,vehicle_type,vehicle_size) VALUES (?,?,?,?)',[plate,...details]);
   res.status(201).json({id:r.insertId});
  } catch(e) {if(e.code==='ER_DUP_ENTRY') throw fail(409,'A truck with this plate number already exists.');throw e;}
 }));
 app.put('/api/admin/trucks/:id',adminOnly,route(async(req,res)=>{
  const details=vehicleDetails(req.body);
  const [result]=await pool.query('UPDATE trucks SET model=?,vehicle_type=?,vehicle_size=? WHERE id=?',[...details,req.params.id]);
  if(!result.affectedRows) throw fail(404,'Truck not found.');
  res.json({ok:true});
 }));
 app.put('/api/admin/trucks/:id/assignment',adminOnly,route(async(req,res)=>{
  const truckId=Number(req.params.id),driverId=req.body.driverId===null?null:Number(req.body.driverId);
  if(!Number.isSafeInteger(truckId)||truckId<=0||(driverId!==null&&(!Number.isSafeInteger(driverId)||driverId<=0))) throw fail(400,'Select a truck and rider.');
  try {await transaction(async c=>{
   // Lock riders before trucks, matching trip assignment's lock order.
   if(driverId!==null) {
    const [[d]]=await c.query("SELECT d.id FROM drivers d LEFT JOIN users u ON u.id=d.user_id WHERE d.id=? AND (d.user_id IS NULL OR u.role='driver') FOR UPDATE",[driverId]);
    if(!d) throw fail(404,'Rider not found.');
   }
   const [[v]]=await c.query('SELECT id FROM trucks WHERE id=? FOR UPDATE',[truckId]);
   if(!v) throw fail(404,'Truck not found.');
   const [[current]]=await c.query('SELECT driver_id FROM truck_assignments WHERE truck_id=? FOR UPDATE',[truckId]);
   if(current?.driver_id===driverId) return;
   const [[busy]]=await c.query(`SELECT COUNT(*) count FROM trips WHERE status IN (${active}) AND (truck_id=? OR driver_id=? OR driver_id=?)`,[truckId,driverId,current?.driver_id??null]);
   if(busy.count) throw fail(409,'Complete active trips before changing this truck or rider assignment.');
   if(driverId===null) {await c.query('DELETE FROM truck_assignments WHERE truck_id=?',[truckId]);return;}
   const [[existing]]=await c.query('SELECT truck_id FROM truck_assignments WHERE driver_id=? FOR UPDATE',[driverId]);
   if(existing) throw fail(409,'This rider already has a truck. Unassign it first.');
   await c.query('INSERT INTO truck_assignments (truck_id,driver_id,assigned_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE driver_id=VALUES(driver_id),assigned_by=VALUES(assigned_by),assigned_at=NOW()',[truckId,driverId,req.user.id]);
  });} catch(e) {if(e.code==='ER_DUP_ENTRY') throw fail(409,'This rider already has a truck. Unassign it first.');throw e;}
  res.json({ok:true});
 }));
}
