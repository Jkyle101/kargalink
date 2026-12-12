import React,{useState} from 'react';
import {Plus,RefreshCw} from 'lucide-react';

export function TrucksPage({api,data,onChanged}) {
 const [adding,setAdding]=useState(false),[form,setForm]=useState({plate:'',model:''}),[choices,setChoices]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const save=async(event)=>{
  event.preventDefault();setBusy(true);setError('');setMessage('');
  try {await api('/admin/trucks',{method:'POST',body:JSON.stringify(form)});setForm({plate:'',model:''});setAdding(false);setMessage('Truck added. You can now assign it to a rider.');await onChanged();}
  catch(e){setError(e.message)}finally{setBusy(false)}
 };
 const assign=async(truck,driverId)=>{
  setBusy(true);setError('');setMessage('');
  try {await api('/admin/trucks/'+truck.id+'/assignment',{method:'PUT',body:JSON.stringify({driverId:driverId||null})});setChoices({});setMessage(driverId?'Truck assigned to rider.':'Truck unassigned.');await onChanged();}
  catch(e){setError(e.message)}finally{setBusy(false)}
 };
 return <>
  <div className="page-heading"><div><div className="eyebrow"><span/> ADMINISTRATION</div><h1>Manage trucks</h1><p>Add trucks and assign them to riders before creating trips.</p></div><button className="primary" disabled={busy} onClick={()=>setAdding(!adding)}><Plus size={18}/> Add truck</button></div>
  {error&&<div className="alert error" role="alert">{error}</div>}{message&&<div className="alert" role="status">{message}</div>}
  {adding&&<section className="panel fleet-create"><h2>Add truck</h2><form onSubmit={save}><label>Plate number<input required maxLength={30} value={form.plate} onChange={e=>setForm({...form,plate:e.target.value})}/></label><label>Truck model<input required maxLength={100} placeholder="e.g. Isuzu N-Series" value={form.model} onChange={e=>setForm({...form,model:e.target.value})}/></label><div className="user-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setAdding(false)}>Cancel</button><button className="primary" disabled={busy}>Save truck</button></div></form></section>}
  <section className="board"><div className="board-heading"><div><h2>Trucks <span className="count">{data.trucks.length}</span></h2><p>Each rider can have one truck. The saved truck is used when assigning a trip.</p></div><button className="refresh" disabled={busy} onClick={onChanged}><RefreshCw size={15}/> Refresh</button></div><div className="table-wrap"><table><thead><tr><th>PLATE</th><th>MODEL</th><th>STATUS</th><th>ASSIGNED RIDER</th><th>ACTIONS</th></tr></thead><tbody>{data.trucks.map(truck=>{
   const selected=choices[truck.id]??String(truck.assigned_driver_id||'');
   const currentRider=data.drivers.find(d=>d.id===truck.assigned_driver_id);
   const locked=!!truck.busy||!!currentRider?.busy;
   return <tr key={truck.id}><td><strong>{truck.plate}</strong></td><td>{truck.model}</td><td>{truck.busy?'On trip':truck.assigned_driver_id?'Assigned':'Unassigned'}</td><td><label className="fleet-rider"><span className="sr-only">Rider for {truck.plate}</span><select aria-label={'Rider for '+truck.plate} disabled={busy||locked} value={selected} onChange={e=>setChoices({...choices,[truck.id]:e.target.value})}><option value="">Unassigned</option>{data.drivers.filter(d=>d.id===truck.assigned_driver_id||(!d.busy&&!d.assigned_truck_id)).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></td><td><button className="secondary" disabled={busy||locked||selected===String(truck.assigned_driver_id||'')} onClick={()=>assign(truck,selected)}>Save assignment</button>{locked&&<small>Complete active trips to change.</small>}</td></tr>
  })}</tbody></table>{!data.trucks.length&&<div className="empty"><strong>No trucks yet</strong><p>Add a truck to assign it to a rider.</p></div>}</div></section>
 </>;
}
