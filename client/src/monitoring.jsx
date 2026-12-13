import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Activity,Users,UserCheck,TriangleAlert,ClipboardList,Search,RefreshCw,ChevronLeft,ChevronRight,ArrowUpRight,Clock3,Radio,CheckCheck} from 'lucide-react';
import {LocationLink} from './driver-location.jsx';
import './operations.css';
import './monitoring.css';

const timestamp=value=>value?value.replace('T',' '):'No update';
const tone=value=>({Available:'green','On trip':'purple',Unavailable:'neutral',Overdue:'red','At risk':'amber',Critical:'red',High:'red',Medium:'amber',Low:'blue',Open:'amber',Resolved:'green'}[value]||'neutral');
function Pill({children}){return <span className={'monitor-pill '+tone(children)}><i/>{children}</span>}
function TripLink({id,code,onOpen}){return <button className="monitor-trip-link" onClick={()=>onOpen(id)}>{code}<ArrowUpRight size={13}/></button>}

function MonitorTable({tab,data,loading,error,onOpen,onAvailability,busyId,initialFilter='All'}) {
 const [query,setQuery]=useState(''),[filter,setFilter]=useState(initialFilter),[page,setPage]=useState(1),[size,setSize]=useState(10);
 const isDrivers=tab==='drivers',isReports=tab==='reports';
 const alerts=[...data.trips.filter(t=>t.delivery_risk!=='On schedule'||t.assignment_unanswered).map(t=>({id:'trip-'+t.id,tripId:t.id,code:t.code,type:t.assignment_unanswered?'Acceptance overdue':'Delivery deadline',status:t.delivery_risk==='On schedule'?'At risk':t.delivery_risk,detail:t.assignment_unanswered?'Assignment unanswered for at least 15 minutes':t.status,date:t.deadline})),...data.reports.filter(r=>!r.resolved_at).map(r=>({id:'report-'+r.id,tripId:r.trip_id,code:r.trip_code,type:r.kind,status:r.severity,detail:'Open report #'+r.id,date:r.created_at}))];
 const records=isDrivers?data.drivers:isReports?data.reports:alerts;
 const filters=isDrivers?['All','Available','On trip','Unavailable']:isReports?['All','Open','Resolved']:['All','Overdue','At risk','Critical','High','Medium','Low'];
 const rows=records.filter(r=>{
  const status=isDrivers?r.availability:isReports?(r.resolved_at?'Resolved':'Open'):r.status;
  const searchable=isDrivers?[r.name,r.availability]:isReports?[r.id,r.trip_code,r.kind,r.severity,r.reporter_name,status]:[r.code,r.type,r.status,r.detail];
  return (filter==='All'||status===filter)&&searchable.some(v=>String(v??'').toLowerCase().includes(query.trim().toLowerCase()));
 });
 const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(page,pages),start=(current-1)*size;
 useEffect(()=>{setPage(p=>Math.min(p,pages))},[pages]);
 const columns=isDrivers?['Driver','Availability','Last location','Last incoming SMS','Last in-app update','Last simulator update','Action']:isReports?['Report / trip','Type','Severity','Reported at','Status','Action']:['Trip','Alert type','Priority','Details','Deadline / reported at','Action'];
 const titles={drivers:['Driver availability & communication','Monitor driver readiness and their latest communication.'],alerts:['Alerts requiring attention','Deadline warnings, unanswered assignments, and open reports.'],reports:['Incident & cargo damage register','Review reported incidents and follow their resolution.']};
 const Icon=isDrivers?Users:isReports?ClipboardList:CheckCheck;
 return <section className="board operations-board monitor-board" aria-busy={loading}>
  <div className="board-heading"><div><h2>{titles[tab][0]} <span className="count">{records.length}</span></h2><p>{titles[tab][1]}</p></div><span className="operations-board-label"><Radio size={14}/> Updates every 30s</span></div>
  <div className="monitor-toolbar"><label className="monitor-search"><Search size={17}/><input aria-label="Search monitoring records" placeholder={isDrivers?'Search drivers…':'Search trip, report, or alert…'} value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></label><div className="monitor-filter"><label htmlFor="monitor-status">{isDrivers?'Availability':isReports?'Report status':'Priority'}</label><select id="monitor-status" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1)}}>{filters.map(f=><option key={f} value={f}>{f==='All'?'All statuses':f}</option>)}</select></div></div>
  <div className="table-wrap"><table className="monitor-table"><thead><tr>{columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead><tbody>
   {rows.slice(start,start+size).map(r=><tr key={r.id}>{isDrivers?<>
    <td><div className="monitor-driver"><span className="monitor-avatar">{r.name?.trim().charAt(0).toUpperCase()||'D'}</span><div><strong>{r.name}</strong><small>Driver #{r.id}</small></div></div></td><td><Pill>{r.availability}</Pill>{!!r.unavailable&&r.availability==='On trip'&&<small>Unavailable after trip</small>}</td>
    <td className="monitor-date">{r.location_updated_at?<><LocationLink lat={r.latitude} lng={r.longitude} label="View location"/><small>{timestamp(r.location_updated_at)}</small></>:'No location yet'}</td>
    <td className="monitor-date">{timestamp(r.last_sms_at)}</td><td className="monitor-date">{timestamp(r.last_app_at)}</td><td className="monitor-date">{timestamp(r.last_simulator_at)}</td><td><button className="secondary" disabled={busyId!==null} onClick={()=>onAvailability(r)}>{busyId===r.id?'Saving…':r.unavailable?'Set available':'Set unavailable'}</button></td>
   </>:isReports?<>
    <td><strong className="monitor-report-id">Report #{r.id}</strong><TripLink id={r.trip_id} code={r.trip_code} onOpen={onOpen}/></td><td>{r.kind}</td><td><Pill>{r.severity}</Pill></td><td className="monitor-date">{timestamp(r.created_at)}</td><td><Pill>{r.resolved_at?'Resolved':'Open'}</Pill></td><td><button className="secondary" onClick={()=>onOpen(r.trip_id)}>View report <ArrowUpRight size={13}/></button></td>
   </>:<>
    <td><TripLink id={r.tripId} code={r.code} onOpen={onOpen}/></td><td>{r.type}</td><td><Pill>{r.status}</Pill></td><td>{r.detail}</td><td className="monitor-date">{timestamp(r.date)}</td><td><button className="secondary" onClick={()=>onOpen(r.tripId)}>View trip <ArrowUpRight size={13}/></button></td>
   </>}</tr>)}
   {!rows.length&&<tr className="operations-state-row"><td colSpan={columns.length}><div className="operations-empty" role="status"><span className="operations-empty-icon"><Icon size={25}/></span><strong>{loading?'Loading monitoring records…':error?'Monitoring records unavailable':query||filter!=='All'?'No matching records':isDrivers?'No drivers to display':isReports?'No incidents reported':'You’re all caught up'}</strong><p>{error?'Use Refresh to try again.':query||filter!=='All'?'Try another search or status filter.':isDrivers?'Drivers will appear here when registered.':isReports?'Incident and cargo damage reports will appear here.':'No deadline, assignment, or report alerts need attention.'}</p>{(query||filter!=='All')&&<button className="secondary" onClick={()=>{setQuery('');setFilter('All');setPage(1)}}>Clear filters</button>}</div></td></tr>}
  </tbody></table></div>
  <div className="operations-table-footer monitor-pagination"><span>Showing <strong>{rows.length?start+1:0}–{Math.min(start+size,rows.length)}</strong> of <strong>{rows.length}</strong> records</span><div className="monitor-page-controls"><label>Rows per page<select aria-label="Rows per page" value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1)}}>{[5,10,25,50].map(n=><option key={n}>{n}</option>)}</select></label><nav aria-label="Monitoring table pagination"><button className="secondary" aria-label="Previous page" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={15}/></button><span aria-live="polite">Page <strong>{current}</strong> of {pages}</span><button className="secondary" aria-label="Next page" disabled={current===pages} onClick={()=>setPage(current+1)}><ChevronRight size={15}/></button></nav></div></div>
 </section>;
}

export function OperationsMonitoringPage({enabled=true,api,role,onOpen,onChanged}) {
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[updated,setUpdated]=useState(null),[busyId,setBusyId]=useState(null),[tab,setTab]=useState('drivers'),[filter,setFilter]=useState('All');
 const pending=useRef(false),mounted=useRef(false);
 const load=useCallback(async()=>{
  if(pending.current)return;
  pending.current=true;setLoading(true);
  try{const result=await api('/operations');if(mounted.current){setData(result);setUpdated(new Date());setError('')}}catch(e){if(mounted.current)setError(e.message)}finally{pending.current=false;if(mounted.current)setLoading(false)}
 },[api]);
 useEffect(()=>{mounted.current=true;if(enabled)load();const timer=enabled?setInterval(load,30000):null;return()=>{mounted.current=false;clearInterval(timer)}},[enabled,load]);
 const availability=async driver=>{
  setBusyId(driver.id);
  try{await api('/drivers/'+driver.id+'/availability',{method:'PUT',body:JSON.stringify({unavailable:!driver.unavailable})});await load();await onChanged?.()}catch(e){setError(e.message)}finally{setBusyId(null)}
 };
 const records=data||{drivers:[],trips:[],reports:[]};
 const available=records.drivers.filter(d=>d.availability==='Available').length,onTrip=records.drivers.filter(d=>d.availability==='On trip').length;
 const alerts=records.trips.filter(t=>t.delivery_risk!=='On schedule'||t.assignment_unanswered).length+records.reports.filter(r=>!r.resolved_at).length;
 const openReports=records.reports.filter(r=>!r.resolved_at).length;
 const selectTab=(value,status='All')=>{setTab(value);setFilter(status)};
 const cards=[{label:role==='driver'?'My availability':'Total drivers',value:records.drivers.length,detail:onTrip+' currently on trip',icon:Users,tone:'purple',tab:'drivers'}, {label:'Available drivers',value:available,detail:'Ready for a new assignment',icon:UserCheck,tone:'lime',tab:'drivers',filter:'Available'}, {label:'Active alerts',value:alerts,detail:'Trips and reports needing attention',icon:TriangleAlert,tone:'amber',tab:'alerts'}, {label:'Open reports',value:openReports,detail:'Incidents and cargo damage',icon:ClipboardList,tone:'rose',tab:'reports',filter:'Open'}];
 const tabs=[{id:'drivers',label:role==='driver'?'My availability':'Driver availability',count:records.drivers.length,icon:Users},{id:'alerts',label:'Active alerts',count:alerts,icon:TriangleAlert},...(role==='driver'?[]:[{id:'reports',label:'Incident reports',count:records.reports.length,icon:ClipboardList}])];
 return <div className="operations-page monitoring-page">
  <div className="page-heading operations-heading"><div><div className="eyebrow"><span/> {role==='driver'?'DRIVER WORKSPACE':'DISPATCH OVERVIEW'}</div><h1>Operations monitoring</h1><p>Live visibility into driver readiness, trip alerts, and incident reports.</p></div><div className="monitor-heading-actions"><span><Clock3 size={13}/>{updated?'Updated '+updated.toLocaleTimeString('en-PH',{hour:'2-digit',minute:'2-digit'}):'Waiting for updates'}</span><button className="secondary" disabled={loading||!enabled} onClick={load}><RefreshCw size={15} className={loading?'monitor-spin':''}/>{loading?'Refreshing…':'Refresh data'}</button></div></div>
  {error&&<div className="alert error" role="alert">{error}{data&&' · Showing the last loaded records.'}</div>}
  {enabled&&<><div className="operations-metrics monitor-metrics">{cards.filter(c=>role!=='driver'||c.tab!=='reports').map(({icon:Icon,...c})=><button className="operations-metric monitor-metric" key={c.label} onClick={()=>selectTab(c.tab,c.filter||'All')}><div className="operations-metric-heading"><span>{c.label}</span><span className={'operations-metric-icon '+c.tone}><Icon size={19}/></span></div><strong className="operations-metric-value">{data?c.value:'—'}</strong><p>{c.detail}<ArrowUpRight size={13}/></p></button>)}</div>
  <div className="monitor-workspace"><div className="monitor-tabs" role="tablist" aria-label="Monitoring views">{tabs.map(({id,label,count,icon:Icon})=><button id={'monitor-tab-'+id} key={id} role="tab" aria-selected={tab===id} aria-controls="monitor-panel" onClick={()=>selectTab(id)}><Icon size={16}/>{label}<span>{data?count:'—'}</span></button>)}</div><div id="monitor-panel" role="tabpanel" aria-labelledby={'monitor-tab-'+tab}><MonitorTable key={tab+filter} tab={tab} initialFilter={filter} data={records} loading={loading||!data&&!error} error={!data&&error} onOpen={onOpen} onAvailability={availability} busyId={busyId}/></div></div>
  <div className="monitor-notes"><span><Activity size={14}/> Auto-refresh every 30 seconds</span><span>Deadline warning: {data?.thresholds?.advanceMinutes??60} min · Assignment timeout: {data?.thresholds?.assignmentMinutes??15} min</span></div><p className="monitor-help">On-trip status takes priority over manual availability. Incoming SMS excludes simulator and in-app messages. Record timestamps use server local time.</p></>}
 </div>;
}
