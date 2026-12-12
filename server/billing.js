const fail=(status,message)=>Object.assign(new Error(message),{status});
const textFields=['companyName','companyAddress','companyPhone','companyEmail','companyWebsite','customer','billingAddress','tin','contactPerson','contactNumber','paymentTerms','bookingReference','pod','paymentMethod','remarks','preparedBy','checkedBy','approvedBy','receivedBy'];
export function invoiceDocument(body) {
 const document={};
 for(const key of textFields) {
  if(typeof body[key]!=='string'||body[key].length>(key==='remarks'?2000:500)) throw fail(400,'Enter valid invoice details.');
  document[key]=body[key].trim();
 }
 if(!document.customer||!document.companyName) throw fail(400,'Company and customer names are required.');
 for(const key of ['invoiceDate','dueDate']) {
  if(typeof body[key]!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body[key])||!Number.isFinite(Date.parse(body[key]))||new Date(body[key]).toISOString().slice(0,10)!==body[key]) throw fail(400,'Enter valid invoice and due dates.');
  document[key]=body[key];
 }
 if(document.dueDate<document.invoiceDate) throw fail(400,'Due date cannot precede invoice date.');
 for(const key of ['pickupTime','deliveryTime']) {
  if(typeof body[key]!=='string'||(body[key]&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(body[key])||!Number.isFinite(Date.parse(body[key]))))) throw fail(400,'Enter valid trip dates.');
  document[key]=body[key];
 }
 if(document.pickupTime&&document.deliveryTime&&document.deliveryTime<document.pickupTime) throw fail(400,'Delivery cannot precede pickup.');
 if(!Array.isArray(body.items)||body.items.length<1||body.items.length>30) throw fail(400,'Add between 1 and 30 charges.');
 document.items=body.items.map(item=>{
  if(!item||typeof item.description!=='string'||!item.description.trim()||item.description.length>200||typeof item.quantity!=='number'||!Number.isFinite(item.quantity)||item.quantity<=0||item.quantity>10000||Math.abs(Math.round(item.quantity*100)-item.quantity*100)>0.000001||!Number.isSafeInteger(item.unitPriceCents)||item.unitPriceCents<0||item.unitPriceCents>100000000) throw fail(400,'Enter a description, positive quantity (up to two decimals), and valid price for every charge.');
  return {description:item.description.trim(),quantity:item.quantity,unitPriceCents:item.unitPriceCents,amountCents:Math.round(item.quantity*item.unitPriceCents)};
 });
 if(typeof body.vatRate!=='number'||!Number.isFinite(body.vatRate)||body.vatRate<0||body.vatRate>100||!Number.isSafeInteger(Math.round(body.vatRate*100))) throw fail(400,'Enter a valid VAT rate.');
 document.vatRate=Math.round(body.vatRate*100)/100;
 document.subtotalCents=document.items.reduce((sum,item)=>sum+item.amountCents,0);
 if(document.subtotalCents>10000000000) throw fail(400,'Invoice total is too large.');
 document.vatCents=Math.round(document.subtotalCents*document.vatRate/100);
 document.totalCents=document.subtotalCents+document.vatCents;
 if(!Number.isSafeInteger(body.paidCents)||body.paidCents<0||body.paidCents>document.totalCents) throw fail(400,'Amount paid must be between zero and the invoice total.');
 document.paidCents=body.paidCents;
 document.balanceCents=document.totalCents-document.paidCents;
 document.paymentStatus=document.balanceCents===0?'PAID':document.paidCents>0?'PARTIALLY PAID':'UNPAID';
 return document;
}
export function registerBilling(app,{pool,route,transaction}) {
 const billingOnly=(req,_res,next)=>['admin','office_staff'].includes(req.user.role)?next():next(fail(403,'Only office staff and admins can access billing.'));
 app.get('/api/billing',billingOnly,route(async(_req,res)=>{
  const [trips]=await pool.query(`SELECT t.id,t.code,t.pickup,t.destination,t.status,b.id billing_record_id,b.created_at billing_created_at,d.name driver_name,v.plate truck_plate,i.id invoice_id,i.number invoice_number,i.updated_at FROM trips t JOIN billing_records b ON b.trip_id=t.id LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN trucks v ON v.id=t.truck_id LEFT JOIN invoices i ON i.trip_id=t.id WHERE t.status='Delivered' ORDER BY t.id DESC`);
  res.json({trips});
 }));
 app.get('/api/billing/trips/:id',billingOnly,route(async(req,res)=>{
  const [[trip]]=await pool.query(`SELECT t.*,d.name driver_name,d.vehicle_type,v.plate truck_plate,v.model truck_model FROM trips t LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN trucks v ON v.id=t.truck_id WHERE t.id=? AND t.status='Delivered'`,[req.params.id]);
  if(!trip) throw fail(404,'Completed trip not found.');
  const [[invoice]]=await pool.query('SELECT * FROM invoices WHERE trip_id=?',[trip.id]);
  const [history]=await pool.query('SELECT event,created_at FROM trip_history WHERE trip_id=? ORDER BY id',[trip.id]);
  res.json({trip,history,invoice:invoice?{...invoice,document:JSON.parse(invoice.document)}:null});
 }));
 app.put('/api/billing/trips/:id',billingOnly,route(async(req,res)=>{
  const document=invoiceDocument(req.body.document||{});
  await transaction(async c=>{
   const [[trip]]=await c.query(`SELECT t.id,t.code,t.pickup,t.destination,t.status,d.name driver_name,d.vehicle_type,v.plate truck_plate,v.model truck_model FROM trips t LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN trucks v ON v.id=t.truck_id WHERE t.id=? FOR UPDATE`,[req.params.id]);
   const [[record]]=await c.query('SELECT id FROM billing_records WHERE trip_id=?',[req.params.id]);
   if(!trip||trip.status!=='Delivered'||!record) throw fail(409,'Only delivered, closed trips are ready for billing.');
   const [[existing]]=await c.query('SELECT id,version,document FROM invoices WHERE trip_id=? FOR UPDATE',[trip.id]);
   if((existing?.version||0)!==req.body.version) throw fail(409,'This invoice changed. Return to billing and reopen it before saving.');
   document.trip=existing?JSON.parse(existing.document).trip:trip;
   if(existing) await c.query('UPDATE invoices SET document=?,version=version+1,updated_by=? WHERE id=?',[JSON.stringify(document),req.user.id,existing.id]);
   else {
    const [result]=await c.query('INSERT INTO invoices (trip_id,document,created_by,updated_by) VALUES (?,?,?,?)',[trip.id,JSON.stringify(document),req.user.id,req.user.id]);
    await c.query('UPDATE invoices SET number=? WHERE id=?',[`INV-${document.invoiceDate.slice(0,4)}-${String(result.insertId).padStart(6,'0')}`,result.insertId]);
   }
   await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[trip.id,existing?'Invoice updated':'Invoice prepared','Billing']);
  });
  res.json({ok:true});
 }));
}
