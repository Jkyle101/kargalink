import React,{useEffect,useState} from 'react';
import {BarChart3,Box,MessageSquareText,Printer,Plus,Route,Trash2,ArrowLeft,RefreshCw} from 'lucide-react';
import {ReportsPage,SmsHistoryPage,TripHistoryPage} from './operations.jsx';
import {BillingStatistics} from './statistics.jsx';
import logo from './assets/ehncorlogo.png';
import './billing.css';

const money=cents=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(cents/100);
const tripsPerPage=10;
const localDate=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const displayDate=value=>value?new Date(value.length===10?value+'T00:00:00':value.replace(' ','T')).toLocaleString('en-PH',value.length===10?{year:'numeric',month:'long',day:'numeric'}:{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'—';
const total=d=>{
 const subtotalCents=d.items.reduce((sum,i)=>sum+Math.round(Number(i.quantity)*Number(i.unitPriceCents)),0);
 const vatCents=Math.round(subtotalCents*Number(d.vatRate)/100),totalCents=subtotalCents+vatCents;
 return {...d,subtotalCents,vatCents,totalCents,balanceCents:totalCents-Number(d.paidCents),paymentStatus:Number(d.paidCents)===totalCents?'PAID':Number(d.paidCents)>0?'PARTIALLY PAID':'UNPAID'};
};
function initialDocument({trip,history},user){
 const today=localDate(),due=new Date(today+'T00:00:00');due.setDate(due.getDate()+15);
 const time=event=>history.find(h=>h.event===event)?.created_at?.replace(' ','T').slice(0,16)||'';
 const reportedTime=time('Delivery reported; awaiting dispatcher verification')||time('Delivery completed');
 return {companyName:'EHNCOR Freight Services, Inc.',companyAddress:'2688 Sitio Mahayahay, Brgy. Bankal, Lapu-Lapu City, Cebu, Philippines',companyPhone:'',companyEmail:'',companyWebsite:'',customer:trip.customer_name||'',billingAddress:'',tin:'',contactPerson:trip.caller_name||'',contactNumber:'',invoiceDate:today,dueDate:new Date(due.getTime()-due.getTimezoneOffset()*60000).toISOString().slice(0,10),paymentTerms:'15 Days',bookingReference:trip.booking_number||'',tripTicket:trip.trip_ticket||'',callerName:trip.caller_name||'',scheduledAt:trip.scheduled_at?.replace(' ','T').slice(0,16)||'',driverName:trip.driver_name||'',vehicleType:trip.vehicle_type||'',vehicleSize:trip.vehicle_size||'',vehiclePlate:trip.truck_plate||'',pickupTime:time('Cargo picked up'),deliveryTime:reportedTime,pod:'',items:['Freight / Hauling Charge','Fuel Surcharge','Toll Charges','Additional Charges (Handling)'].map(description=>({description,quantity:1,unitPriceCents:description==='Freight / Hauling Charge'?'':0})),vatRate:12,paidCents:0,paymentMethod:'Bank Transfer / Check / Cash',remarks:`Charges are based on the completed delivery (${trip.code}).\nPayment is due within 15 days from invoice date.\nFor billing concerns, please contact our accounting office.`,preparedBy:user.name,checkedBy:'',approvedBy:'',receivedBy:'',trip};
}
const customerFields=[['customer','Customer / Company Name'],['billingAddress','Billing Address'],['tin','TIN'],['contactPerson','Contact Person'],['contactNumber','Contact Number']];
export function OfficeApp({api,user,onLogout,Sidebar}){
 const [page,setPage]=useState('billing');
 const pages={billing:{label:'Billing',icon:Box},trips:{label:'Trip history',icon:Route},sms:{label:'SMS history',icon:MessageSquareText},reports:{label:'Reports',icon:BarChart3}};
 return <div className="app">
  <Sidebar workspace="OFFICE STAFF">
   <nav aria-label="Office workspace">{Object.entries(pages).map(([id,{label,icon:Icon}])=><button key={id} className={page===id?'active':''} aria-current={page===id?'page':undefined} onClick={()=>setPage(id)}><Icon size={18}/> {label}</button>)}</nav>
  </Sidebar>
  <main className="main">
   <header className="topbar"><div className="breadcrumb">Workspace / <strong>{pages[page].label}</strong></div><div className="top-right"><span className="avatar">{user.name.charAt(0)}</span><div className="profile"><strong>{user.name}</strong><small>Office staff</small></div><button className="logout" onClick={onLogout}>Sign out</button></div></header>
   <div className="content">
    <div hidden={page!=='billing'}><BillingPage api={api} user={user}/></div>
    {page==='trips'&&<TripHistoryPage api={api}/>}
    {page==='sms'&&<SmsHistoryPage api={api}/>}
    {page==='reports'&&<ReportsPage api={api}/>}
   </div>
  </main>
 </div>;
}
export function BillingPage({api,user}){
 const [trips,setTrips]=useState([]),[selected,setSelected]=useState(null),[document,setDocument]=useState(null),[saved,setSaved]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[preview,setPreview]=useState(false),[search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const [billingFrom,setBillingFrom]=useState(''),[billingTo,setBillingTo]=useState(''),[tripPage,setTripPage]=useState(1);
 const [sampleNotice,setSampleNotice]=useState('');
 const load=async()=>{try{setTrips((await api('/billing')).trips);setError('')}catch(e){setError(e.message)}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const samples=trips.filter(trip=>trip.is_sample);
 const regular=trips.filter(trip=>!trip.is_sample);
 const groups={all:trips,ready:regular.filter(trip=>!trip.invoice_id),prepared:regular.filter(trip=>trip.invoice_id),samples};
 const query=search.trim().toLowerCase();
 const invalidDates=billingFrom&&billingTo&&billingFrom>billingTo;
 const filtered=invalidDates?[]:groups[filter].filter(trip=>{
  const billingDate=trip.billing_created_at?.slice(0,10);
  if(billingFrom&&(!billingDate||billingDate<billingFrom)) return false;
  if(billingTo&&(!billingDate||billingDate>billingTo)) return false;
  return !query||[trip.code,trip.booking_number,trip.trip_ticket,trip.customer_name,trip.invoice_number,trip.driver_name,trip.truck_plate,trip.pickup,trip.destination].some(value=>value?.toLowerCase().includes(query));
 });
 const totalPages=Math.max(1,Math.ceil(filtered.length/tripsPerPage));
 const currentPage=Math.min(tripPage,totalPages);
 const pageStart=(currentPage-1)*tripsPerPage;
 const pageTrips=filtered.slice(pageStart,pageStart+tripsPerPage);
 useEffect(()=>{setTripPage(page=>Math.min(page,totalPages))},[totalPages]);
 const updateFilter=(setter,value)=>{setter(value);setTripPage(1)};
 const clearFilters=()=>{setSearch('');setFilter('all');setBillingFrom('');setBillingTo('');setTripPage(1)};
 const hasFilters=search||filter!=='all'||billingFrom||billingTo;
 const open=async id=>{
  setBusy(true);setError('');
  try {
   const result=await api('/billing/trips/'+id);
   const defaults=initialDocument(result,user), invoice=result.invoice;
   const d=invoice?{...defaults,...invoice.document}:defaults;
   if(invoice&&!invoice.complete) {
    for(const key of ['bookingReference','tripTicket','customer','callerName','scheduledAt','pickupTime','deliveryTime','driverName','vehicleType','vehicleSize','vehiclePlate']) {
     if(!d[key]?.trim()) d[key]=defaults[key];
    }
    d.driverName=invoice.document.driverName||invoice.document.trip.driver_name||d.driverName;
    d.vehiclePlate=invoice.document.vehiclePlate||invoice.document.trip.truck_plate||d.vehiclePlate;
   }
   setSelected(result);setDocument(d);setSaved(invoice?JSON.stringify(d):null);setPreview(!!invoice?.complete);
  } catch(e){setError(e.message)}finally{setBusy(false)}
 };
 const set=(key,value)=>setDocument(d=>({...d,[key]:value}));
 const generateSample=async()=>{
  setBusy(true);setError('');setSampleNotice('');
  try {
   const sample=await api('/billing/sample-transactions',{method:'POST'});
   clearFilters();setFilter('samples');
   await load();
   await open(sample.id);
  } catch(error){setError(error.message)}finally{setBusy(false)}
 };
 const resetSamples=async()=>{
  if(!window.confirm('Remove all sample transactions and their invoices?')) return;
  setBusy(true);setError('');setSampleNotice('');
  try {
   const {removed}=await api('/billing/sample-transactions',{method:'DELETE'});
   updateFilter(setFilter,'all');
   setSampleNotice(removed===1?'Removed 1 sample transaction.':'Removed '+removed+' sample transactions.');
   await load();
  } catch(error){setError(error.message)}finally{setBusy(false)}
 };
 const save=async e=>{e.preventDefault();setBusy(true);setError('');try{await api('/billing/trips/'+selected.trip.id,{method:'PUT',body:JSON.stringify({document,version:selected.invoice?.version||0})});await open(selected.trip.id);await load()}catch(e){setError(e.message)}finally{setBusy(false)}};
 const dirty=document&&JSON.stringify(document)!==saved;
 const printable=selected?.invoice?.complete&&!dirty;
 const back=()=>{if(dirty&&!window.confirm('Leave without saving your invoice changes?'))return;setSelected(null);setDocument(null);setError('');load()};
 const field=(key,label,type='text')=><label key={key}>{label}<input type={type} required maxLength={500} value={document[key]} onChange={e=>set(key,e.target.value)}/></label>;
 if(selected&&document){
  const calculated=total(document);
  return <div className="billing-workspace"><div className="page-heading billing-controls"><div><div className="eyebrow"><span/> INVOICE PREPARATION</div><h1>{selected.invoice?.number||'New invoice'}</h1><p>{selected.trip.code} · {dirty?'Unsaved changes':printable?'Saved invoice':'Required details missing'}</p></div><div className="billing-actions"><button className="secondary" onClick={back}><ArrowLeft size={15}/> Billing</button><button className="secondary" disabled={!preview&&!printable} onClick={()=>setPreview(!preview)}>{preview?'Edit invoice':'Preview'}</button><button className="secondary" disabled={!preview||!printable||busy} onClick={()=>window.print()}><Printer size={15}/> Print / Save PDF</button></div></div>{error&&<div className="alert error billing-controls" role="alert">{error}</div>}
   {preview&&printable?<Invoice document={calculated} number={selected.invoice.number} sample={!!selected.trip.is_sample}/>:<form className="invoice-editor billing-controls" onSubmit={save}>
    <section className="panel"><h2>Company details</h2><p className="billing-help">Confirm company contact details before printing.</p><div className="billing-fields">{field("companyName","Company name")}{field("companyAddress","Company address")}{field("companyPhone","Company phone")}{field("companyEmail","Company email","email")}{field("companyWebsite","Company website")}</div></section>
    <section className="panel"><h2>Bill to</h2><div className="billing-fields">{customerFields.map(([k,l])=>field(k,l))}</div></section>
    <section className="panel"><h2>Invoice and trip details</h2><p className="billing-help">{selected.trip.code} · {selected.trip.pickup} → {selected.trip.destination} · Delivered</p><div className="billing-fields">{field('invoiceDate','Invoice date','date')}{field('dueDate','Due date','date')}{field('paymentTerms','Payment terms')}{field('bookingReference','Booking number')}{field('tripTicket','Trip ticket')}{field('callerName','Caller name')}{field('scheduledAt','Scheduled trip date & time','datetime-local')}{field('driverName','Driver name')}{field('vehicleType','Vehicle type')}{field('vehicleSize','Truck / vehicle size')}{field('vehiclePlate','Plate number')}{field('pickupTime','Pickup date & time','datetime-local')}{field('deliveryTime','Delivery date & time','datetime-local')}{field('pod','Proof of delivery reference')}</div><p className="billing-help">Complete every field to save and print the invoice. Use the actual size or fleet code. For vehicles without a size classification, enter N/A.</p></section>
    <section className="panel"><h2>Transportation charges</h2><div className="table-wrap"><table className="charge-editor responsive-records" role="table" aria-label="Transportation charges"><thead><tr><th>Description</th><th>Qty</th><th>Unit price (PHP)</th><th>Amount</th><th/></tr></thead><tbody>{document.items.map((item,index)=><tr key={index}><td data-label="Description"><input aria-label={'Charge '+(index+1)+' description'} required maxLength={200} value={item.description} onChange={e=>set('items',document.items.map((i,n)=>n===index?{...i,description:e.target.value}:i))}/></td><td data-label="Quantity"><input aria-label={'Charge '+(index+1)+' quantity'} type="number" required min="0.01" max="10000" step="0.01" value={item.quantity} onChange={e=>set('items',document.items.map((i,n)=>n===index?{...i,quantity:e.target.value===''?'':Number(e.target.value)}:i))}/></td><td data-label="Unit price (PHP)"><input aria-label={'Charge '+(index+1)+' unit price'} type="number" required min="0" max="1000000" step="0.01" value={item.unitPriceCents===''?'':item.unitPriceCents/100} onChange={e=>set('items',document.items.map((i,n)=>n===index?{...i,unitPriceCents:e.target.value===''?'':Math.round(Number(e.target.value)*100)}:i))}/></td><td data-label="Amount">{money(Math.round(item.quantity*item.unitPriceCents))}</td><td data-label=""><button type="button" className="icon-btn" aria-label={'Remove charge '+(index+1)} disabled={document.items.length===1} onClick={()=>set('items',document.items.filter((_,n)=>n!==index))}><Trash2 size={16}/></button></td></tr>)}</tbody></table></div><button type="button" className="secondary" disabled={document.items.length>=30} onClick={()=>set('items',[...document.items,{description:'',quantity:1,unitPriceCents:''}])}><Plus size={15}/> Add charge</button><div className="billing-fields"><label>VAT rate (%)<input type="number" required min="0" max="100" step="0.01" value={document.vatRate} onChange={e=>set('vatRate',e.target.value===''?'':Number(e.target.value))}/></label><label>Amount paid (PHP)<input type="number" required min="0" max={calculated.totalCents/100} step="0.01" value={document.paidCents===''?'':document.paidCents/100} onChange={e=>set('paidCents',e.target.value===''?'':Math.round(Number(e.target.value)*100))}/></label>{field('paymentMethod','Payment method')}</div><div className="billing-totals"><span>Subtotal <strong>{money(calculated.subtotalCents)}</strong></span><span>VAT <strong>{money(calculated.vatCents)}</strong></span><span>Total amount due <strong>{money(calculated.totalCents)}</strong></span><span>Outstanding balance <strong>{money(calculated.balanceCents)}</strong></span></div></section>
    <section className="panel"><h2>Remarks and signatories</h2><label>Remarks<textarea required maxLength={2000} rows={4} value={document.remarks} onChange={e=>set('remarks',e.target.value)}/></label><div className="billing-fields">{[['preparedBy','Prepared by'],['checkedBy','Checked by'],['approvedBy','Approved by'],['receivedBy','Received by']].map(([k,l])=>field(k,l))}</div></section><div className="billing-actions"><button className="primary" disabled={busy}>{busy?'Saving…':'Save invoice'}</button></div>
   </form>}</div>;
 }
 return <>
  <div className="page-heading"><div><div className="eyebrow"><span/> BILLING WORKSPACE</div><h1>Billing & invoices</h1><p>Verified deliveries have billing records ready for invoice preparation.</p></div><button className="refresh" disabled={busy} onClick={load}><RefreshCw size={15}/> Refresh</button></div>
  {error&&<div className="alert error" role="alert">{error}</div>}
  {sampleNotice&&<div className="alert" role="status">{sampleNotice}</div>}
  {user.role==='admin'&&<section className="panel sample-actions" aria-labelledby="sample-transactions-heading">
   <div><h2 id="sample-transactions-heading">Sample transactions</h2><p>Generate a sample delivery with an invoice ready to print.</p></div>
   <div className="billing-actions">
    <button className="secondary" disabled={busy||!samples.length} onClick={resetSamples}><Trash2 size={15}/> Reset samples</button>
    <button className="primary" disabled={busy} onClick={generateSample}><Plus size={15}/> Generate sample transaction</button>
   </div>
  </section>}
  {!loading&&(!error||trips.length>0)&&<BillingStatistics trips={regular}/>}
  <section className="board completed-trips" aria-labelledby="completed-trips-heading" aria-busy={loading}>
   <div className="board-heading"><h2 id="completed-trips-heading">Completed trips</h2></div>
   <div className="billing-filters">
    <label className="billing-trip-search">Search<input type="search" placeholder="Trip, customer, invoice, or vehicle" value={search} onChange={e=>updateFilter(setSearch,e.target.value)}/></label>
    <label>Billing status<select value={filter} onChange={e=>updateFilter(setFilter,e.target.value)}><option value="all">All completed trips</option><option value="ready">Ready for billing</option><option value="prepared">Invoice prepared</option><option value="samples">Sample transactions</option></select></label>
    <label>Billing date from<input type="date" value={billingFrom} onChange={e=>updateFilter(setBillingFrom,e.target.value)} aria-invalid={!!invalidDates} aria-describedby={invalidDates?'billing-date-error':undefined}/></label>
    <label>Billing date to<input type="date" value={billingTo} onChange={e=>updateFilter(setBillingTo,e.target.value)} aria-invalid={!!invalidDates} aria-describedby={invalidDates?'billing-date-error':undefined}/></label>
    <button type="button" className="secondary" disabled={!hasFilters} onClick={clearFilters}>Clear filters</button>
    {invalidDates&&<p className="billing-date-error" id="billing-date-error" role="alert">The end date must be on or after the start date.</p>}
   </div>
   <div className="table-wrap">
    <table className="responsive-records" role="table" aria-label="Completed trips">
     <thead><tr><th scope="col">Trip</th><th scope="col">Route</th><th scope="col">Driver / Vehicle</th><th scope="col">Billing date</th><th scope="col">Invoice</th><th scope="col">Action</th></tr></thead>
     <tbody>{pageTrips.map(trip=><tr key={trip.id} onClick={event=>{
      if(!busy&&!event.target.closest('button')) open(trip.id);
     }}>
      <td data-label="Trip"><strong className="trip-code">{trip.code}</strong>{trip.is_sample===1&&<small>Sample transaction</small>}</td>
      <td data-label="Route"><span>{trip.pickup} → {trip.destination}</span></td>
      <td data-label="Driver / vehicle"><span>{trip.driver_name||'—'}</span><small>{trip.truck_plate||'—'}</small></td>
      <td data-label="Billing date" className="billing-trip-date"><span>{displayDate(trip.billing_created_at?.slice(0,10))}</span></td>
      <td data-label="Invoice"><strong>{trip.invoice_number||'Ready for billing'}</strong></td>
      <td data-label=""><button className="secondary" disabled={busy} aria-label={`${trip.invoice_id?'View':'Prepare'} invoice for ${trip.code}`} onClick={()=>open(trip.id)}>{trip.invoice_id?'View invoice':'Prepare invoice'}</button></td>
     </tr>)}</tbody>
    </table>
    {!pageTrips.length&&<div className="empty" role="status"><strong>{loading?'Loading…':hasFilters?'No trips match these filters':'No completed trips found'}</strong></div>}
   </div>
   {pageTrips.length>0&&<div className="table-footer billing-pagination">
    <span role="status">{pageStart+1}–{pageStart+pageTrips.length} of {filtered.length} trips</span>
    {totalPages>1&&<nav aria-label="Completed trips pagination">
     <button type="button" className="secondary" disabled={currentPage===1} onClick={()=>setTripPage(currentPage-1)}>Previous</button>
     <span>Page {currentPage} of {totalPages}</span>
     <button type="button" className="secondary" disabled={currentPage===totalPages} onClick={()=>setTripPage(currentPage+1)}>Next</button>
    </nav>}
   </div>}
  </section>
 </>;
}
function Invoice({document:d,number,sample}){
 const t=d.trip;
 const row=(label,value)=><div className="invoice-detail-row" key={label}><strong>{label}:</strong><span>{value||'—'}</span></div>;
 return <article className="invoice-paper" aria-label="Invoice preview">{sample&&<div className="sample-invoice-banner">Sample invoice · For training only</div>}<header className="invoice-brand"><div><img src={logo} alt="EHNCOR Freight Services, Inc."/><p>TRUCKING · HAULING · FREIGHT TRANSPORT</p></div><address><strong>{d.companyName}</strong><span>{d.companyAddress}</span>{[d.companyPhone,d.companyEmail,d.companyWebsite].filter(Boolean).map((v,i)=><span key={i}>{v}</span>)}</address></header><div className="invoice-intro"><div><h1>INVOICE</h1><p>FREIGHT TRANSPORTATION SERVICE</p></div><dl>{[['INVOICE NO.',number||'Assigned when saved'],['INVOICE DATE',displayDate(d.invoiceDate)],['DUE DATE',displayDate(d.dueDate)],['PAYMENT TERMS',d.paymentTerms]].map(([l,v])=><div key={l}><dt>{l}</dt><dd>{v||'—'}</dd></div>)}</dl></div><section className="invoice-customer"><h2>BILL TO</h2>{customerFields.map(([k,l])=>row(l,d[k]))}</section><section className="invoice-section"><h2>TRIP AND DELIVERY DETAILS</h2><div className="invoice-trip-grid"><div>{row('Trip ID',t.code)}{row('Booking Number',d.bookingReference)}{row('Trip Ticket',d.tripTicket)}{row('Caller Name',d.callerName)}{row('Driver Name',d.driverName)}{row('Vehicle Type',d.vehicleType)}{row('Truck / Vehicle Size',d.vehicleSize)}{row('Plate Number',d.vehiclePlate)}</div><div>{row('Pickup Location (Origin)',t.pickup)}{row('Delivery Location (Destination)',t.destination)}{row('Scheduled Trip',displayDate(d.scheduledAt))}{row('Pickup Date & Time',displayDate(d.pickupTime))}{row('Delivery Date & Time',displayDate(d.deliveryTime))}{row('Delivery Status','DELIVERED')}{row('Proof of Delivery (POD)',d.pod)}</div></div></section><section className="invoice-section"><h2>TRANSPORTATION CHARGES</h2><table className="invoice-charges"><thead><tr><th>DESCRIPTION</th><th>QTY</th><th>UNIT PRICE</th><th>AMOUNT</th></tr></thead><tbody>{d.items.map((i,n)=><tr key={n}><td>{i.description}</td><td>{i.quantity}</td><td>{money(i.unitPriceCents)}</td><td>{money(Math.round(i.quantity*i.unitPriceCents))}</td></tr>)}<tr><td colSpan={2} className="invoice-blank"/><td>Subtotal</td><td>{money(d.subtotalCents)}</td></tr><tr><td colSpan={2} className="invoice-blank"/><td>VAT ({d.vatRate}%)</td><td>{money(d.vatCents)}</td></tr><tr className="invoice-grand"><td colSpan={2} className="invoice-blank"/><td>TOTAL AMOUNT DUE</td><td>{money(d.totalCents)}</td></tr></tbody></table></section><div className="invoice-bottom-grid"><section className="invoice-section"><h2>PAYMENT INFORMATION</h2>{row('Payment Method',d.paymentMethod)}{row('Payment Status',<b className={'invoice-payment '+(d.paymentStatus==='PAID'?'paid':'')}>{d.paymentStatus}</b>)}{row('Amount Paid',money(d.paidCents))}{row('Outstanding Balance',money(d.balanceCents))}</section><section className="invoice-section"><h2>REMARKS</h2><p className="invoice-remarks">{d.remarks}</p></section></div><div className="invoice-signatures">{[['Prepared by','preparedBy','Billing Staff'],['Checked by','checkedBy','Dispatcher'],['Approved by','approvedBy','Operations Manager'],['Received by','receivedBy',"Customer’s Authorized Representative"]].map(([label,key,title])=><div key={key}><strong>{label}:</strong><span>{d[key]||'\u00a0'}</span><em>{title}</em></div>)}</div><footer>Thank you for choosing EHNCOR Freight Services, Inc.!</footer></article>;
}
