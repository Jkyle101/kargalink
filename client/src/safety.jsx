import React,{useEffect,useState} from 'react';

const time=value=>value?value.replace('T',' '):'No update';
export {OperationsMonitoringPage} from './monitoring.jsx';

const initial={kind:'Incident',severity:'Medium',location:'',description:'',cargoAffected:''};
export function TripReports({api,trip,role}) {
 const [reports,setReports]=useState([]),[form,setForm]=useState(initial),[evidence,setEvidence]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reading,setReading]=useState(false),[show,setShow]=useState(false),[notes,setNotes]=useState({}),[images,setImages]=useState({});
 const load=async()=>{try{setReports((await api('/trips/'+trip.id+'/reports')).reports);setError('')}catch(e){setError(e.message)}};
 useEffect(()=>{load();const timer=setInterval(load,30000);return()=>clearInterval(timer)},[trip.id]);
 const change=(key,value)=>setForm(f=>({...f,[key]:value}));
 const select=async e=>{
  const files=[...e.target.files];setError('');setEvidence([]);setReading(true);
  try{
   if(files.length>2||files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>250*1024))throw Error('Choose up to two JPEG, PNG, or WebP images, each no larger than 250 KB.');
   setEvidence(await Promise.all(files.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read image.'));reader.readAsDataURL(file)}))));
  }catch(e){setError(e.message)}finally{setReading(false)}
 };
 const submit=async e=>{
  e.preventDefault();setBusy(true);setError('');try{await api('/trips/'+trip.id+'/reports',{method:'POST',body:JSON.stringify({...form,evidence})});setForm(initial);setEvidence([]);setShow(false);await load()}catch(e){setError(e.message)}finally{setBusy(false)}
 };
 const resolve=async(r)=>{setBusy(true);try{await api('/trip-reports/'+r.id+'/resolve',{method:'POST',body:JSON.stringify({resolution:notes[r.id]||''})});await load()}catch(e){setError(e.message)}finally{setBusy(false)}};
 const view=async(id)=>{try{const result=await api('/report-evidence/'+id);setImages(v=>({...v,[id]:result.image}))}catch(e){setError(e.message)}};
 return <section className="panel safety-reports"><div className="log-heading"><div><h2>Incidents and cargo damage</h2><p>Record breakdowns, accidents, other incidents, and damaged cargo. Open reports alert dispatch.</p></div>{trip.driver_id&&<button className="secondary" onClick={()=>setShow(!show)}>{show?'Close form':'Report incident or damage'}</button>}</div>{error&&<p className="form-error" role="alert">{error}</p>}{show&&<form onSubmit={submit} className="safety-form"><label>Report type<select value={form.kind} onChange={e=>change('kind',e.target.value)}>{['Breakdown','Accident','Incident','Cargo damage'].map(k=><option key={k}>{k}</option>)}</select></label><label>Severity<select value={form.severity} onChange={e=>change('severity',e.target.value)}>{['Low','Medium','High','Critical'].map(k=><option key={k}>{k}</option>)}</select></label><label>Incident location<input required maxLength={200} value={form.location} onChange={e=>change('location',e.target.value)}/></label><label>Description<textarea required maxLength={4000} value={form.description} onChange={e=>change('description',e.target.value)}/></label><label>Affected cargo / quantity{form.kind==='Cargo damage'?' (required)':' (optional)'}<input required={form.kind==='Cargo damage'} maxLength={500} value={form.cargoAffected} onChange={e=>change('cargoAffected',e.target.value)}/></label><label>Evidence images (optional, up to 2, 250 KB each)<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={reading||busy} onChange={select}/></label><button className="primary" disabled={busy||reading}>{busy?'Saving...':'Submit report'}</button></form>}{reports.map(r=><article key={r.id} className="safety-report"><h3>#{r.id} {r.kind} · {r.severity} · {r.resolved_at?'Resolved':'Open'}</h3><p>{time(r.created_at)} · {r.reporter_name||'Former user'} · {r.location}</p><p className="report-description">{r.description}</p>{r.cargo_affected&&<p>Affected cargo: {r.cargo_affected}</p>}<div className="report-evidence">{r.evidence.map(e=><div key={e.id}>{images[e.id]?<a href={images[e.id]} download={'report-'+r.id+'-evidence-'+e.id}><img src={images[e.id]} alt={'Evidence for report '+r.id}/></a>:<button className="secondary" onClick={()=>view(e.id)}>View evidence #{e.id}</button>}</div>)}</div>{r.resolved_at?<p className="report-description">Resolved {time(r.resolved_at)} by {r.resolver_name||'Former user'}: {r.resolution}</p>:role!=='driver'&&<form onSubmit={e=>{e.preventDefault();resolve(r)}}><label>Resolution<textarea required maxLength={1000} value={notes[r.id]||''} onChange={e=>setNotes({...notes,[r.id]:e.target.value})}/></label><button className="secondary" disabled={busy}>Resolve report</button></form>}</article>)}{!reports.length&&<p>No incident or damage reports for this trip.</p>}</section>;
}
