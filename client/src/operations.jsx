import React,{useEffect,useState} from 'react';
import {ArrowDownLeft,ArrowUpRight,BarChart3,CalendarDays,CheckCheck,ChevronLeft,ChevronRight,Clock3,Download,Info,ListFilter,MessageSquareText,RefreshCw,Route,TriangleAlert} from 'lucide-react';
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
  <section className="board operations-board" aria-busy={busy}><div className="board-heading"><div><h2>Trip records <span className="count">{data?.trips.length??0}</span></h2><p>Delivery status and timing for your reporting period.</p></div><span className="operations-board-label">{from||to?'Filtered results':'All dates'}</span></div><div className="table-wrap"><table><thead><tr>{['Trip','Driver','Status','Deadline','Delivery report','Delay events'].map(s=><th key={s} scope="col">{s}</th>)}</tr></thead><tbody>{data?.trips.map(t=><tr key={t.id}><td><strong className="trip-code">{t.code}</strong></td><td>{t.driver_name||'Unassigned'}</td><td><StatusPill status={t.status}/></td><td>{display(t.deadline)}</td><td>{t.delivered_at?display(t.delivered_at):<span className="operations-muted">Not reported</span>}</td><td><span className={'operations-delay-count'+(Number(t.delay_count)>0?' has-delays':'')}>{t.delay_count}</span></td></tr>)}{!data?.trips.length&&<TableState columns={6} loading={busy} error={error} icon={BarChart3} title="No trips in this reporting period" description="Try a different date range. New trips will appear here as they are created."/>}</tbody></table></div><div className="operations-table-footer"><span>{data?.trips.length??0} trip records</span><span>Delivery timing is based on driver reports</span></div></section>
 </div>;
}

export function SmsHistoryPage({api}) {
 const [page,setPage]=useState(1),[messages,setMessages]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(true);
 const load=async()=>{setBusy(true);try{setMessages((await api('/sms/history?page='+page)).messages);setError('')}catch(e){setError(e.message)}finally{setBusy(false)}};
 useEffect(()=>{load()},[page]);
 return <div className="operations-page sms-history-page">
  <div className="page-heading operations-heading"><div><div className="eyebrow"><span/> COMMUNICATIONS</div><h1>SMS transaction history</h1><p>Review incoming messages, outgoing SMS, and in-app conversations.</p></div><button className="secondary" disabled={busy} onClick={load}><RefreshCw size={15}/>{busy?'Refreshing…':'Refresh'}</button></div>
  {error&&<div className="alert error" role="alert">{error}</div>}
  <section className="board operations-board" aria-busy={busy}><div className="board-heading"><div><h2>Message transactions <span className="count">{messages.length}</span></h2><p>Includes unmatched SMS and clearly labeled in-app messages.</p></div><span className="operations-board-label"><MessageSquareText size={14}/> 100 per page</span></div><div className="table-wrap"><table className="operations-sms-table"><thead><tr>{['Time','Trip / Driver','Phone / Channel','Direction','Message','Status'].map(s=><th key={s} scope="col">{s}</th>)}</tr></thead><tbody>{messages.map(m=><tr key={m.id}><td className="operations-timestamp">{display(m.created_at)}</td><td><strong className="trip-code">{m.trip_code||'Unmatched'}</strong><small>{m.driver_name||'Unknown driver'}</small></td><td>{m.phone||'In-app'}</td><td><span className={'operations-direction '+(m.direction==='Incoming'?'incoming':'outgoing')}>{m.direction==='Incoming'?<ArrowDownLeft size={13}/>:<ArrowUpRight size={13}/>} {m.direction}</span></td><td className="sms-history-body">{m.body}</td><td><span className={'operations-message-status'+(/fail|reject|unknown/i.test(m.status)?' needs-attention':'')}>{m.status}</span></td></tr>)}{!messages.length&&<TableState columns={6} loading={busy} error={error} icon={MessageSquareText} title={page===1?'No message transactions yet':'No messages on this page'} description={page===1?'Incoming SMS and messages sent through the app will appear here.':'Use Previous to return to earlier transactions.'}/>}</tbody></table></div><div className="operations-table-footer operations-pagination"><span>{messages.length?`${(page-1)*100+1}–${(page-1)*100+messages.length} transactions`:'0 transactions'} on this page</span><nav aria-label="Message history pagination"><button className="secondary" disabled={page===1||busy} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={14}/> Previous</button><span aria-current="page">Page {page}</span><button className="secondary" disabled={messages.length<100||busy} onClick={()=>setPage(p=>p+1)}>Next <ChevronRight size={14}/></button></nav></div></section>
 </div>;
}
