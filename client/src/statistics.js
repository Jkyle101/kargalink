export const tripStatuses=['Queued','Assigned','Accepted','In transit','Delayed','Arrived','Delivery reported','Delivered'];
const openStatuses=new Set(tripStatuses.slice(0,6));
export const percentage=(value,total)=>total?Math.round(value/total*1000)/10:null;
const timestamp=value=>value?Date.parse(value.replace(' ','T')):NaN;

function monthSeries(months, counts) {
 const last=[...months.keys()].sort().at(-1);
 if(!last) return [];
 const end=new Date(last+'-01T00:00:00Z');
 return Array.from({length:6},(_,index)=>{
  const date=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-5+index,1));
  const key=date.toISOString().slice(0,7);
  return {...counts,...months.get(key),key,label:date.toLocaleDateString('en-PH',{month:'short',year:'2-digit',timeZone:'UTC'})};
 });
}

export function tripStatistics(trips,now=Date.now()) {
 const statuses=tripStatuses.map(label=>({label,value:trips.filter(t=>t.status===label).length}));
 const completed=trips.filter(t=>t.status==='Delivered').length;
 const months=new Map();
 for(const trip of trips){
  const key=trip.created_at?.slice(0,7);
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(key||''))continue;
  const month=months.get(key)||{key,total:0,completed:0};
  month.total++;if(trip.status==='Delivered')month.completed++;months.set(key,month);
 }
 const trend=monthSeries(months,{total:0,completed:0});
 return {statuses,trend,completed,completionRate:percentage(completed,trips.length),overdue:trips.filter(t=>openStatuses.has(t.status)&&timestamp(t.deadline)<now).length};
}

export function fleetStatistics(drivers,trucks){
 const readiness={onTrip:0,unavailable:0,reserved:0,profileIncomplete:0,available:0};
 for(const driver of drivers){
  if(Number(driver.busy)) readiness.onTrip++;
  else if(Number(driver.unavailable)) readiness.unavailable++;
  else if(Number(driver.vehicle_reserved)) readiness.reserved++;
  else if(![driver.vehicle_type,driver.vehicle_model,driver.vehicle_plate].every(field=>field?.trim())) readiness.profileIncomplete++;
  else readiness.available++;
 }
 const busyTrucks=trucks.filter(truck=>Number(truck.busy)).length;
 const assignedTrucks=trucks.filter(truck=>!Number(truck.busy)&&truck.assigned_driver_id!=null).length;
 return {...readiness,busyTrucks,assignedTrucks,unassignedTrucks:trucks.length-busyTrucks-assignedTrucks};
}

function invoiceCents(value){
 const cents=/^\d+$/.test(String(value))?Number(value):NaN;
 return Number.isSafeInteger(cents)?cents:null;
}
export function billingStatistics(trips){
 const overview={ready:0,invoiced:0,billed:0,paid:0,balance:0,settled:0,partial:0,unpaid:0,unknown:0};
 const months=new Map();
 for(const trip of trips){
  if(!trip.invoice_id){overview.ready++;continue;}
  overview.invoiced++;
  const billed=invoiceCents(trip.invoice_total_cents),paid=invoiceCents(trip.invoice_paid_cents);
  if(billed===null||paid===null||paid>billed){overview.unknown++;continue;}
  overview.billed+=billed;overview.paid+=paid;overview.balance+=billed-paid;
  if(paid===billed) overview.settled++;
  else if(paid>0) overview.partial++;
  else overview.unpaid++;
  const key=trip.invoice_date?.slice(0,7);
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(key||'')) continue;
  const month=months.get(key)||{billed:0,paid:0};
  month.billed+=billed;month.paid+=paid;months.set(key,month);
 }
 return {...overview,trend:monthSeries(months,{billed:0,paid:0})};
}

export function driverStatistics(trips){
 const drivers=new Map();
 for(const trip of trips){
  if(trip.driver_id==null)continue;
  const row=drivers.get(trip.driver_id)||{id:trip.driver_id,name:trip.driver_name||'Unknown driver',total:0,completed:0,delayed:0,measured:0,onTime:0};
  row.total++;if(Number(trip.delay_count)>0)row.delayed++;
  if(trip.status==='Delivered'){
   row.completed++;
   const delivered=timestamp(trip.delivered_at),deadline=timestamp(trip.deadline);
   if(Number.isFinite(delivered)&&Number.isFinite(deadline)){row.measured++;if(delivered<=deadline)row.onTime++;}
  }
  drivers.set(trip.driver_id,row);
 }
 return [...drivers.values()].map(row=>({...row,onTimeRate:percentage(row.onTime,row.measured)})).sort((a,b)=>b.completed-a.completed||b.total-a.total||a.name.localeCompare(b.name));
}
