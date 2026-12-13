import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,BarChart3,CalendarDays,CheckCheck,ChevronLeft,ChevronRight,Clock3,Download,Info,ListFilter,MessageSquareText,RefreshCw,Route,Search,TriangleAlert} from 'lucide-react';
import './operations.css';
import {TripCharts,DriverPerformance} from './statistics.jsx';

export const activeStatuses=['Assigned','Accepted','In transit','Delayed','Arrived'];
export function tripActions(status) {
 return status==='Assigned'?['ACCEPT','START']:status==='Accepted'?['START']:status==='In transit'?['DELAY','ARRIVED','DELIVERED']:status==='Delayed'?['START','ARRIVED','DELIVERED']:status==='Arrived'?['DELIVERED']:[];
}
export function DeliveryAlerts({trips,onOpen}) {
 const pending=trips.filter(t=>t.status==='Delivery reported');
 return pending.length?<section className="panel delivery-alert" role="status" aria-live="polite"><h2>{pending.length} deliveries awaiting verification</h2><p>Drivers reported delivery. Review each trip before releasing it to billing.</p>{pending.map(t=><button key={t.id} className="secondary" onClick={()=>onOpen(t.id)}>{t.code}: Review delivery</button>)}</section>:null;
}
export function VerifyDelivery({trip,api,onVerified}) {
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const verify=async()=>{
  if(!window.confirm('Verify '+trip.code+' has been delivered? This will close the trip and create its billing record.'))return;
  setBusy(true);setError('');
  try{await api('/trips/'+trip.id+'/verify-delivery',{method:'POST'});await onVerified()}catch(e){setError(e.message)}finally{setBusy(false)}
 };
 return <section className="panel delivery-alert"><h2>Driver reported delivery</h2><p>Check delivery with the driver and review the conversation before verifying.</p>{error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy} onClick={verify}>{busy?'Verifying…':'Verify delivery and create billing record'}</button></section>;
}
const display=value=>value?value.replace('T',' '):'—';
function downloadCsv(trips){
 const cell=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
 const rows=[['Trip','Driver','Status','Created','Deadline','Started','Arrived','Delivered (driver report)','Delay events'],...trips.map(t=>[t.code,t.driver_name,t.status,t.created_at,t.deadline,t.started_at,t.arrived_at,t.delivered_at,t.delay_count])];
 const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='delivery-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function TableState({columns,loading,error,icon:Icon,title,description}) {
 return <tr className="operations-state-row"><td colSpan={columns}><div className="operations-empty" role="status"><span className="operations-empty-icon"><Icon size={24}/></span><strong>{loading?'Loading records…':error?'Records could not be loaded':title}</strong><p>{loading?'Your records will appear here shortly.':error?'Please try refreshing again.':description}</p></div></td></tr>;
}
function StatusPill({status}) {
 return <span className={'badge '+status.toLowerCase().replace(/\s/g,'-')}><i/>{status}</span>;
}

export function TripHistoryPage({api}) {
 const [trips,setTrips]=useState([]),[search,setSearch]=useState(''),[detail,setDetail]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(true);
 const load=async()=>{
  setBusy(true);setError('');
  try{setTrips((await api('/trips')).trips)}catch(e){setError(e.message)}finally{setBusy(false)}
 };
 const open=async id=>{
  setBusy(true);setError('');
  try{setDetail(await api('/trips/'+id))}catch(e){setError(e.message)}finally{setBusy(false)}
 };
 useEffect(()=>{load()},[]);

 if(detail){
  const {trip,history}=detail;
  return <div className="operations-page">
   <div className="page-heading operations-heading">
    <div><h1>{trip.code}</h1><StatusPill status={trip.status}/></div>
    <button className="secondary" onClick={()=>setDetail(null)}><ArrowLeft size={15}/> Back to trip history</button>
   </div>
   <section className="panel">
    <h2>Trip details</h2>
    <div className="route-card"><div><span>Pickup</span><strong>{trip.pickup}</strong></div><ArrowRight size={18}/><div><span>Destination</span><strong>{trip.destination}</strong></div></div>
    <div className="detail-grid">
     <div><span>Booking number<strong>{trip.booking_number||'—'}</strong></span></div>
     <div><span>Trip ticket<strong>{trip.trip_ticket||'—'}</strong></span></div>
     <div><span>Customer<strong>{trip.customer_name||'—'}</strong></span></div>
     <div><span>Caller<strong>{trip.caller_name||'—'}</strong></span></div>
     <div><span>Scheduled trip<strong>{display(trip.scheduled_at)}</strong></span></div>
     <div><span>Cargo<strong>{trip.cargo}</strong></span></div>
     <div><span>Deadline<strong>{display(trip.deadline)}</strong></span></div>
     <div><span>Driver<strong>{trip.driver_name||'Unassigned'}</strong></span></div>
     <div><span>Vehicle<strong>{[trip.truck_plate,trip.vehicle_type,trip.vehicle_size].filter(Boolean).join(' · ')||'Unassigned'}</strong></span></div>
    </div>
    <h3 className="activity-title">Trip activity</h3>
    {history.length?<div className="timeline">{history.map(event=><div className="history" key={event.id}><i/><div><strong>{event.event}</strong><p>{event.source} · {display(event.created_at)}</p></div></div>)}</div>:<p className="operations-muted">No activity has been recorded for this trip.</p>}
   </section>
  </div>;
 }

 const query=search.trim().toLowerCase();
 const visible=trips.filter(trip=>[trip.code,trip.booking_number,trip.trip_ticket,trip.customer_name,trip.caller_name,trip.pickup,trip.destination,trip.driver_name,trip.truck_plate,trip.vehicle_size,trip.vehicle_type,trip.status].some(value=>value?.toLowerCase().includes(query)));
 return <div className="operations-page">
  <div className="page-heading operations-heading">
   <div><h1>Trip history</h1><p>Review trip details and recorded status changes.</p></div>
   <button className="secondary" disabled={busy} onClick={load}><RefreshCw size={15}/> Refresh</button>
  </div>
  {error&&<div className="alert error" role="alert">{error}</div>}
  <section className="board operations-board" aria-busy={busy}>
   <div className="board-heading">
    <h2>Trip records <span className="count">{visible.length}</span></h2>
    <label className="search"><Search size={16}/><input type="search" aria-label="Search trip history" placeholder="Search trips…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   </div>
   <div className="table-wrap"><table className="operations-trip-table responsive-records" role="table" aria-label="Trip history">
    <thead><tr>{['Trip / Booking / Ticket','Route','Scheduled','Customer / Caller','Driver / Vehicle','Status','Activity'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{visible.map(trip=><tr key={trip.id}>
     <td data-label="Trip"><strong className="trip-code">{trip.code}</strong>{trip.booking_number&&<small>Booking {trip.booking_number}</small>}{trip.trip_ticket&&<small>Ticket {trip.trip_ticket}</small>}</td>
     <td data-label="Route"><strong>{trip.pickup}</strong><small>To {trip.destination}</small></td>
     <td data-label="Scheduled">{display(trip.scheduled_at)}</td>
     <td data-label="Customer / caller">{trip.customer_name||'—'}{trip.caller_name&&<small>{trip.caller_name}</small>}</td>
     <td data-label="Driver / vehicle">{trip.driver_name||'Unassigned'}{trip.truck_plate&&<small>{[trip.truck_plate,trip.vehicle_type,trip.vehicle_size].filter(Boolean).join(' · ')}</small>}</td>
     <td data-label="Status"><StatusPill status={trip.status}/></td>
     <td data-label=""><button className="secondary" disabled={busy} aria-label={'View history for '+trip.code} onClick={()=>open(trip.id)}>View history</button></td>
    </tr>)}
    {!visible.length&&<TableState columns={7} loading={busy} error={error} icon={Route} title={query?'No matching trips':'No trips yet'} description={query?'Try another booking number, trip ticket, customer, or location.':'Trips will appear here as they are created.'}/>}
    </tbody>
   </table></div>
  </section>
 </div>;
}

export function ReportsPage({api}) {
 const [data,setData]=useState(null),[from,setFrom]=useState(''),[to,setTo]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true);
 const load=async()=>{setBusy(true);setError('');try{setData(await api('/reports?'+new URLSearchParams({from,to})))}catch(e){setError(e.message)}finally{setBusy(false)}};
 useEffect(()=>{load()},[]);
 const summary=data?.summary;
 const metrics=summary?[
  {label:'Completed trips',value:summary.completed,detail:'Verified deliveries',icon:CheckCheck,tone:'lime'},
  {label:'Trips with delays',value:summary.delayedTrips,detail:'At least one reported delay',icon:Route,tone:'amber'},
  {label:'Delay events',value:summary.delayEvents,detail:'Total reported delays',icon:TriangleAlert,tone:'rose'},
  {label:'On-time deliveries',value:summary.onTimeRate===null?'—':summary.onTimeRate+'%',detail:'Of measured deliveries',icon:BarChart3,tone:'purple'},
  {label:'Average delivery time',value:summary.averageMinutes===null?'—':summary.averageMinutes+' min',detail:'Pickup to delivery report',icon:Clock3,tone:'blue'},
  {label:'Awaiting verification',value:summary.awaitingVerification,detail:'Ready for dispatcher review',icon:CheckCheck,tone:'purple'}
 ]:[];
 return <div className="operations-page reports-page">
  <div className="page-heading operations-heading"><div><div className="eyebrow"><span/> DELIVERY INSIGHTS</div><h1>Delivery reports</h1><p>Track delivery performance, delays, and completed trips.</p></div><button className="secondary" disabled={!data||busy||!data.trips.length} onClick={()=>downloadCsv(data.trips)}><Download size={15}/> Export CSV</button></div>
  <form className="operations-filters" onSubmit={e=>{e.preventDefault();load()}}><div className="operations-filter-intro"><span className="operations-filter-icon"><ListFilter size={18}/></span><div><strong>Reporting period</strong><p>Filter by trip creation date</p></div></div><div className="operations-filter-fields"><label>From date<input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label><label>To date<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label><button className="primary" disabled={busy}><CalendarDays size={15}/>{busy?'Loading…':'Apply dates'}</button></div></form>
  {error&&<div className="alert error" role="alert">{error}<button onClick={load}>Retry</button></div>}
  {summary&&<><div className="operations-metrics">{metrics.map(({label,value,detail,icon:Icon,tone})=><article className="operations-metric" key={label}><div className="operations-metric-heading"><span>{label}</span><span className={'operations-metric-icon '+tone}><Icon size={17}/></span></div><strong className="operations-metric-value">{value}</strong><p>{detail}</p></article>)}</div><div className="operations-timing-note"><Info size={17}/><p><strong>{summary.measuredDeliveries} measured deliveries</strong><span className="operations-note-divider">·</span>{summary.onTime} on time<span className="operations-note-divider">·</span>{summary.late} late<span className="operations-note-explanation">Timing uses the driver’s delivery report. Historical records without timestamps are excluded.</span></p></div></>}
  {data&&<><TripCharts trips={data.trips}/><DriverPerformance trips={data.trips}/></>}
  <section className="board operations-board" aria-busy={busy}><div className="board-heading"><div><h2>Trip records <span className="count">{data?.trips.length??0}</span></h2><p>Delivery status and timing for your reporting period.</p></div><span className="operations-board-label">{from||to?'Filtered results':'All dates'}</span></div><div className="table-wrap"><table className="responsive-records" role="table" aria-label="Trip records"><thead><tr>{['Trip','Driver','Status','Deadline','Delivery report','Delay events'].map(s=><th key={s} scope="col">{s}</th>)}</tr></thead><tbody>{data?.trips.map(t=><tr key={t.id}><td data-label="Trip"><strong className="trip-code">{t.code}</strong></td><td data-label="Driver">{t.driver_name||'Unassigned'}</td><td data-label="Status"><StatusPill status={t.status}/></td><td data-label="Deadline">{display(t.deadline)}</td><td data-label="Delivery report">{t.delivered_at?display(t.delivered_at):<span className="operations-muted">Not reported</span>}</td><td data-label="Delay events"><span className={'operations-delay-count'+(Number(t.delay_count)>0?' has-delays':'')}>{t.delay_count}</span></td></tr>)}{!data?.trips.length&&<TableState columns={6} loading={busy} error={error} icon={BarChart3} title="No trips in this reporting period" description="Try a different date range. New trips will appear here as they are created."/>}</tbody></table></div><div className="operations-table-footer"><span>{data?.trips.length??0} trip records</span><span>Delivery timing is based on driver reports</span></div></section>
 </div>;
}

function useSmsHistory(api,path) {
 const [revision,setRevision]=useState(0),[result,setResult]=useState(null);
 useEffect(()=>{
  const request=new AbortController();
  api(path,{signal:request.signal}).then(data=>{
   if(!request.signal.aborted) setResult({path,revision,data});
  }).catch(error=>{
   if(!request.signal.aborted) setResult({path,revision,error:error.message});
  });
  return ()=>request.abort();
 },[api,path,revision]);
 const current=result?.path===path&&result.revision===revision?result:null;
 return {data:current?.data,error:current?.error,busy:!current,refresh:()=>setRevision(value=>value+1)};
}

function HistoryPagination({label,page,hasNext,busy,onPageChange,previous='Previous',next='Next'}) {
 return <div className="operations-table-footer operations-pagination sms-history-pagination">
  <nav aria-label={label}>
   <button className="secondary" disabled={page===1||busy} onClick={()=>onPageChange(page-1)}><ChevronLeft size={14}/> {previous}</button>
   <span aria-current="page">Page {page}</span>
   <button className="secondary" disabled={!hasNext||busy} onClick={()=>onPageChange(page+1)}>{next} <ChevronRight size={14}/></button>
  </nav>
 </div>;
}

function conversationTitle(trip) {
 return trip.trip_id===null?'Unmatched messages':trip.trip_code||'Trip #'+trip.trip_id;
}

function SmsConversationCard({api,trip,onClose}) {
 const dialog=useRef(null);
 const [page,setPage]=useState(1);
 const {data,error,busy,refresh}=useSmsHistory(api,'/sms/history?tripId='+(trip.trip_id??'unmatched')+'&page='+page);
 const messages=data?.messages??[];
 useEffect(()=>{dialog.current.showModal()},[]);

 return <dialog ref={dialog} className="board sms-conversation-card" aria-labelledby="sms-conversation-title" onClose={onClose}>
  <header className="trip-chat-header">
   <span className="chat-avatar"><MessageSquareText size={19}/></span>
   <div className="sms-conversation-title">
    <h2 id="sms-conversation-title">{conversationTitle(trip)}</h2>
    {trip.pickup&&<p>{trip.pickup} → {trip.destination}</p>}
   </div>
   <button className="secondary" onClick={()=>dialog.current.close()}>Close</button>
  </header>
  <div className="chat-messages sms-conversation-messages" role="region" aria-label="Conversation messages" aria-busy={busy} tabIndex={0}>
   {messages.length>0?[...messages].reverse().map(message=>{
    const outgoing=message.direction==='Outgoing';
    return <article className={'chat-message'+(outgoing?' chat-mine':'')} key={message.id}>
     <div className="chat-sender">{outgoing?'Outgoing':message.driver_name?'Incoming · '+message.driver_name:'Incoming'}</div>
     <p className="chat-bubble">{message.body}</p>
     <div className="chat-meta">
      <time dateTime={message.created_at.replace(' ','T')}>{display(message.created_at)}</time>
      <span>{message.phone?'SMS · '+message.phone:'In-app'}</span>
      {message.status!=='In-app'&&<span className={'operations-message-status'+(/fail|reject|unknown/i.test(message.status)?' needs-attention':'')}>{message.status}</span>}
     </div>
    </article>;
   }):<div className="chat-empty">
    <MessageSquareText size={24}/>
    {error?<><p role="alert">{error}</p><button className="secondary" onClick={refresh}>Retry</button></>:<strong role="status">{busy?'Loading messages…':'No messages on this page'}</strong>}
   </div>}
  </div>
  <HistoryPagination label="Conversation pagination" page={page} hasNext={data?.hasNext} busy={busy} onPageChange={setPage} previous="Newer" next="Older"/>
 </dialog>;
}

export function SmsHistoryPage({api}) {
 const [page,setPage]=useState(1),[selected,setSelected]=useState(null);
 const {data,error,busy,refresh}=useSmsHistory(api,'/sms/history/conversations?page='+page);
 const conversations=data?.conversations??[];

 return <div className="operations-page sms-history-page">
  <div className="page-heading operations-heading">
   <div><h1>SMS history</h1><p>Conversations by trip, ordered by latest message.</p></div>
   <button className="secondary" disabled={busy} onClick={refresh}><RefreshCw size={15}/> Refresh</button>
  </div>
  {error&&<div className="alert error" role="alert">{error}</div>}
  <section className="board operations-board" aria-label="Trip conversations" aria-busy={busy}>
   {conversations.length>0?<ul className="sms-history-list">
    {conversations.map(trip=><li key={trip.trip_id??'unmatched'}>
     <button type="button" className="sms-history-trip" aria-haspopup="dialog" onClick={()=>setSelected(trip)}>
      <span className="chat-avatar"><MessageSquareText size={18}/></span>
      <span className="sms-history-trip-details">
       <strong className="trip-code">{conversationTitle(trip)}</strong>
       {trip.pickup&&<span>{trip.pickup} → {trip.destination}</span>}
       {trip.trip_id!==null&&trip.driver_name&&<span>{trip.driver_name}</span>}
      </span>
      <span className="sms-history-trip-meta">
       <span>{trip.message_count} {Number(trip.message_count)===1?'message':'messages'}</span>
       <time dateTime={trip.last_message_at.replace(' ','T')}>{display(trip.last_message_at)}</time>
      </span>
      <ChevronRight className="sms-history-chevron" size={17}/>
     </button>
    </li>)}
   </ul>:<div className="operations-empty" role="status">
    <span className="operations-empty-icon"><MessageSquareText size={24}/></span>
    <strong>{busy?'Loading conversations…':error?'Conversations could not be loaded':'No conversations on this page'}</strong>
   </div>}
   {(page>1||data?.hasNext)&&<HistoryPagination label="Trip conversation list pagination" page={page} hasNext={data?.hasNext} busy={busy} onPageChange={setPage}/>}
  </section>
  {selected&&<SmsConversationCard api={api} trip={selected} onClose={()=>setSelected(null)}/>}
 </div>;
}
