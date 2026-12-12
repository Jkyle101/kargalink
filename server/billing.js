import {validLocalMinute} from './trip-log.js';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const textFields={
 companyName:'company name',companyAddress:'company address',companyPhone:'company phone',companyEmail:'company email',companyWebsite:'company website',
 customer:'customer name',billingAddress:'billing address',tin:'TIN',contactPerson:'contact person',contactNumber:'contact number',paymentTerms:'payment terms',
 bookingReference:'booking number',tripTicket:'trip ticket',callerName:'caller name',driverName:'driver name',vehicleType:'vehicle type',vehicleSize:'vehicle size',vehiclePlate:'plate number',
 pod:'proof of delivery reference',paymentMethod:'payment method',remarks:'remarks',preparedBy:'prepared by',checkedBy:'checked by',approvedBy:'approved by',receivedBy:'received by'
};
export function invoiceDocument(body) {
 const document={};
 for(const [key,label] of Object.entries(textFields)) {
  const value=typeof body[key]==='string'?body[key].trim():'';
  if(!value||value.length>(key==='remarks'?2000:500)) throw fail(400,'Enter a valid value for '+label+'.');
  document[key]=value;
 }
 if(!/^[^\s@]+@[^\s@]+$/.test(document.companyEmail)) throw fail(400,'Enter a valid company email.');
 for(const key of ['invoiceDate','dueDate']) {
  if(typeof body[key]!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body[key])||!Number.isFinite(Date.parse(body[key]))||new Date(body[key]).toISOString().slice(0,10)!==body[key]) throw fail(400,'Enter valid invoice and due dates.');
  document[key]=body[key];
 }
 if(document.dueDate<document.invoiceDate) throw fail(400,'Due date cannot precede invoice date.');
 for(const [key,label] of [['scheduledAt','scheduled trip'],['pickupTime','pickup'],['deliveryTime','delivery']]) {
  if(!validLocalMinute(body[key])) throw fail(400,'Enter a valid '+label+' date and time.');
  document[key]=body[key];
 }
 if(document.deliveryTime<document.pickupTime) throw fail(400,'Delivery cannot precede pickup.');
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
function invoiceComplete(document) {
 try {
  invoiceDocument(document);
  return true;
 } catch(error) {
  if(error.status!==400) throw error;
  return false;
 }
}
async function insertInvoice(c,tripId,document,userId,prefix='INV') {
 const [result]=await c.query('INSERT INTO invoices (trip_id,document,created_by,updated_by) VALUES (?,?,?,?)',[tripId,JSON.stringify(document),userId,userId]);
 const number=prefix+'-'+document.invoiceDate.slice(0,4)+'-'+String(result.insertId).padStart(6,'0');
 await c.query('UPDATE invoices SET number=? WHERE id=?',[number,result.insertId]);
 return number;
}

export async function createSampleTransaction(c,userId=null) {
 const [[dates]]=await c.query(`SELECT DATE_FORMAT(CURRENT_DATE - INTERVAL 1 DAY,'%Y-%m-%d') tripDate,
  DATE_FORMAT(CURRENT_DATE,'%Y-%m-%d') invoiceDate, DATE_FORMAT(CURRENT_DATE + INTERVAL 15 DAY,'%Y-%m-%d') dueDate`);
 const pickup='Cebu City sample warehouse',destination='Mandaue sample distribution center';
 const customer='Sample Retail Company',callerName='Sample Booking Contact';
 const scheduledAt=dates.tripDate+'T08:00',pickupTime=dates.tripDate+'T08:10',deliveryTime=dates.tripDate+'T10:30';
 const [inserted]=await c.query(`INSERT INTO trips (pickup,destination,cargo,deadline,customer_name,caller_name,scheduled_at,status,created_at,is_sample)
  VALUES (?,?,?,?,?,?,?,'Delivered',?,TRUE)`,[pickup,destination,'Sample shipment of packaged goods',dates.tripDate+' 12:00:00',customer,callerName,dates.tripDate+' 08:00:00',dates.tripDate+' 07:30:00']);
 const id=inserted.insertId,code='SAMPLE-'+id,bookingReference='SAMPLE-BK-'+id,tripTicket='SAMPLE-TT-'+id;
 await c.query('UPDATE trips SET code=?,booking_number=?,trip_ticket=? WHERE id=?',[code,bookingReference,tripTicket,id]);

 const document=invoiceDocument({
  companyName:'EHNCOR Freight Services, Inc.',companyAddress:'Sample billing office, Cebu',companyPhone:'+63 000 000 0000',
  companyEmail:'billing@example.test',companyWebsite:'example.test',
  customer,billingAddress:'Sample billing address, Mandaue',tin:'000-000-000-000',contactPerson:callerName,contactNumber:'+63 000 000 0000',
  paymentTerms:'15 days',bookingReference,tripTicket,callerName,driverName:'Sample Driver',vehicleType:'Closed van',vehicleSize:'14F',vehiclePlate:'SAMPLE 014',
  scheduledAt,pickupTime,deliveryTime,invoiceDate:dates.invoiceDate,dueDate:dates.dueDate,
  pod:'SAMPLE-POD-'+id,paymentMethod:'Bank transfer',remarks:'Training example. The charges and payment details are illustrative.',
  preparedBy:'Sample Billing Staff',checkedBy:'Sample Dispatcher',approvedBy:'Sample Operations Manager',receivedBy:'Sample Customer Representative',
  items:[{description:'Freight / Hauling Charge',quantity:1,unitPriceCents:650000},{description:'Toll Charges',quantity:1,unitPriceCents:50000}],
  vatRate:12,paidCents:0
 });
 document.trip={id,code,pickup,destination,status:'Delivered'};
 await c.query('INSERT INTO delivery_verifications (trip_id,verified_at) VALUES (?,?)',[id,dates.tripDate+' 10:45:00']);
 await c.query('INSERT INTO billing_records (trip_id,created_at) VALUES (?,?)',[id,dates.tripDate+' 10:45:00']);
 const number=await insertInvoice(c,id,document,userId,'SAMPLE-INV');
 await c.query('INSERT INTO trip_history (trip_id,event,source,created_at) VALUES ?',[[
  [id,'Sample trip created','Sample transaction',dates.tripDate+' 07:30:00'],
  [id,'Cargo picked up','Sample transaction',dates.tripDate+' 08:10:00'],
  [id,'Delivery reported; awaiting dispatcher verification','Sample transaction',dates.tripDate+' 10:30:00'],
  [id,'Delivery completed','Sample transaction',dates.tripDate+' 10:45:00']
 ]]);
 await c.query("INSERT INTO trip_history (trip_id,event,source) VALUES (?,'Invoice prepared','Sample transaction')",[id]);
 return {id,code,number};
}

async function resetSampleTransactions(c) {
 const [candidates]=await c.query('SELECT id FROM trips WHERE is_sample=TRUE');
 if(!candidates.length) return 0;
 const [locked]=await c.query('SELECT id FROM trips WHERE id IN (?) AND is_sample=TRUE ORDER BY id FOR UPDATE',[candidates.map(row=>row.id)]);
 if(!locked.length) return 0;
 const ids=locked.map(row=>row.id);
 for(const table of ['invoices','billing_records','delivery_verifications','trip_history']) {
  await c.query('DELETE FROM '+table+' WHERE trip_id IN (?)',[ids]);
 }
 const [result]=await c.query('DELETE FROM trips WHERE id IN (?) AND is_sample=TRUE',[ids]);
 return result.affectedRows;
}

export function registerBilling(app,{pool,route,transaction}) {
 const billingOnly=(req,_res,next)=>['admin','office_staff'].includes(req.user.role)?next():next(fail(403,'Only office staff and admins can access billing.'));
 const sampleAdmin=(req,_res,next)=>req.user.role==='admin'?next():next(fail(403,'Only admins can manage sample transactions.'));
 app.post('/api/billing/sample-transactions',sampleAdmin,route(async(req,res)=>{
  const sample=await transaction(c=>createSampleTransaction(c,req.user.id));
  res.status(201).json(sample);
 }));
 app.delete('/api/billing/sample-transactions',sampleAdmin,route(async(_req,res)=>{
  const removed=await transaction(resetSampleTransactions);
  res.json({removed});
 }));
 app.get('/api/billing',billingOnly,route(async(_req,res)=>{
  const [trips]=await pool.query(`SELECT t.id,t.code,t.pickup,t.destination,t.status,t.is_sample,t.booking_number,t.trip_ticket,t.customer_name,b.id billing_record_id,b.created_at billing_created_at,
   IF(t.is_sample,JSON_UNQUOTE(JSON_EXTRACT(i.document,'$.driverName')),d.name) driver_name,
   IF(t.is_sample,JSON_UNQUOTE(JSON_EXTRACT(i.document,'$.vehiclePlate')),v.plate) truck_plate,
   i.id invoice_id,i.number invoice_number,i.updated_at,
   JSON_UNQUOTE(JSON_EXTRACT(i.document,'$.invoiceDate')) invoice_date,
   JSON_UNQUOTE(JSON_EXTRACT(i.document,'$.totalCents')) invoice_total_cents,
   JSON_UNQUOTE(JSON_EXTRACT(i.document,'$.paidCents')) invoice_paid_cents
   FROM trips t JOIN billing_records b ON b.trip_id=t.id LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN trucks v ON v.id=t.truck_id LEFT JOIN invoices i ON i.trip_id=t.id WHERE t.status='Delivered' ORDER BY t.id DESC`);
  res.json({trips});
 }));
 app.get('/api/billing/trips/:id',billingOnly,route(async(req,res)=>{
  const [[trip]]=await pool.query(`SELECT t.*,d.name driver_name,v.vehicle_type,v.vehicle_size,v.plate truck_plate,v.model truck_model FROM trips t LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN trucks v ON v.id=t.truck_id WHERE t.id=? AND t.status='Delivered'`,[req.params.id]);
  if(!trip) throw fail(404,'Completed trip not found.');
  const [[invoice]]=await pool.query('SELECT * FROM invoices WHERE trip_id=?',[trip.id]);
  const [history]=await pool.query('SELECT event,created_at FROM trip_history WHERE trip_id=? ORDER BY id',[trip.id]);
  const document=invoice?JSON.parse(invoice.document):null;
  res.json({trip,history,invoice:invoice?{...invoice,document,complete:invoiceComplete(document)}:null});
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
   else await insertInvoice(c,trip.id,document,req.user.id);
   await c.query('INSERT INTO trip_history (trip_id,event,source) VALUES (?,?,?)',[trip.id,existing?'Invoice updated':'Invoice prepared','Billing']);
  });
  res.json({ok:true});
 }));
}
