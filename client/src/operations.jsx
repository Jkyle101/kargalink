import React,{useEffect,useState} from 'react';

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
export function ReportsPage({api}){
 const [data,setData]=useState(null),[from,setFrom]=useState(''),[to,setTo]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{setBusy(true);setError('');try{setData(await api('/reports?'+new URLSearchParams({from,to})))}catch(e){setError(e.message)}finally{setBusy(false)}};
 useEffect(()=>{load()},[]);
 return <><div className="page-heading"><div><h1>Delivery reports</h1><p>Filter by trip creation date. Delivery timing uses the driver report, before dispatcher verification.</p></div><button className="secondary" disabled={!data||busy} onClick={()=>downloadCsv(data.trips)}>Export CSV</button></div><form className="report-filters" onSubmit={e=>{e.preventDefault();load()}}><label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button className="primary" disabled={busy}>{busy?'Loading…':'Apply dates'}</button></form>{error&&<p className="alert error" role="alert">{error}</p>}{data&&<><div className="stats">{[['Completed / verified',data.summary.completed],['Trips with delays',data.summary.delayedTrips],['Delay events',data.summary.delayEvents],['On-time deliveries',data.summary.onTimeRate===null?'—':data.summary.onTimeRate+'%'],['Average delivery time',data.summary.averageMinutes===null?'—':data.summary.averageMinutes+' min'],['Awaiting verification',data.summary.awaitingVerification]].map(([label,value])=><div className="stat" key={label}><span>{label}</span><div className="stat-number">{value}</div></div>)}</div><p>{data.summary.measuredDeliveries} verified deliveries with recorded delivery times: {data.summary.onTime} on time, {data.summary.late} late. Missing historical timestamps are excluded from timing metrics.</p><section className="board"><div className="table-wrap"><table><thead><tr>{['Trip','Driver','Status','Deadline','Delivery report','Delay events'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{data.trips.map(t=><tr key={t.id}><td>{t.code}</td><td>{t.driver_name||'—'}</td><td>{t.status}</td><td>{display(t.deadline)}</td><td>{display(t.delivered_at)}</td><td>{t.delay_count}</td></tr>)}</tbody></table>{!data.trips.length&&<p>No trips in this date range.</p>}</div></section></>}</>;
}
export function SmsHistoryPage({api}){
 const [page,setPage]=useState(1),[messages,setMessages]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{setBusy(true);try{setMessages((await api('/sms/history?page='+page)).messages);setError('')}catch(e){setError(e.message)}finally{setBusy(false)}};
 useEffect(()=>{load()},[page]);
 return <><div className="page-heading"><div><h1>SMS transaction history</h1><p>Incoming and outgoing SMS, including messages without a matching trip. In-app entries are labeled.</p></div><button className="secondary" disabled={busy} onClick={load}>Refresh</button></div>{error&&<p className="alert error" role="alert">{error}</p>}<section className="board"><div className="table-wrap"><table><thead><tr>{['Time','Trip / Driver','Phone','Direction','Message','Status'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{messages.map(m=><tr key={m.id}><td>{display(m.created_at)}</td><td>{m.trip_code||'Unmatched'}<small>{m.driver_name||'Unknown driver'}</small></td><td>{m.phone||'In-app'}</td><td>{m.direction}</td><td className="sms-history-body">{m.body}</td><td>{m.status}</td></tr>)}</tbody></table>{!messages.length&&<p>No messages on this page.</p>}</div></section><div className="report-filters"><button className="secondary" disabled={page===1||busy} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page}</span><button className="secondary" disabled={messages.length<100||busy} onClick={()=>setPage(p=>p+1)}>Next</button></div></>;
}
