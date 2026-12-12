export const tripStatuses=['Queued','Assigned','Accepted','In transit','Delayed','Arrived','Delivery reported','Delivered'];
const openStatuses=new Set(tripStatuses.slice(0,6));
export const percentage=(value,total)=>total?Math.round(value/total*1000)/10:null;
const timestamp=value=>value?Date.parse(value.replace(' ','T')):NaN;

export function tripStatistics(trips,now=Date.now()) {
 const statuses=tripStatuses.map(label=>({label,value:trips.filter(t=>t.status===label).length}));
 const completed=trips.filter(t=>t.status==='Delivered').length;
 const months=new Map();
 for(const trip of trips){
  const key=trip.created_at?.slice(0,7);
  if(!/^\d{4}-\d{2}$/.test(key||''))continue;
  const month=months.get(key)||{key,total:0,completed:0};
  month.total++;if(trip.status==='Delivered')month.completed++;months.set(key,month);
 }
 const sorted=[...months.values()].sort((a,b)=>a.key.localeCompare(b.key));
 // Include empty months so gaps in activity remain visible.
 const trend=[];
 if(sorted.length){
  const last=sorted.at(-1).key;
  const end=new Date(last+'-01T00:00:00Z');
  for(let offset=5;offset>=0;offset--){
   const date=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-offset,1));
   const key=date.toISOString().slice(0,7);
   trend.push({...months.get(key),key,total:months.get(key)?.total||0,completed:months.get(key)?.completed||0,label:date.toLocaleDateString('en-PH',{month:'short',year:'2-digit',timeZone:'UTC'})});
  }
 }
 return {statuses,trend,completed,completionRate:percentage(completed,trips.length),overdue:trips.filter(t=>openStatuses.has(t.status)&&timestamp(t.deadline)<now).length};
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
