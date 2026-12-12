import React,{useState} from 'react';
import {Plus,RefreshCw} from 'lucide-react';

const emptyTruck={plate:'',model:'',vehicleType:'',vehicleSize:''};

export function TrucksPage({api,data,onChanged}) {
 const [editing,setEditing]=useState(null),[form,setForm]=useState(emptyTruck),[choices,setChoices]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const save=async(event)=>{
  event.preventDefault();setBusy(true);setError('');setMessage('');
  try {await api('/admin/trucks'+(editing==='new'?'':'/'+editing),{method:editing==='new'?'POST':'PUT',body:JSON.stringify(form)});setMessage(editing==='new'?'Truck added.':'Truck details saved.');setEditing(null);await onChanged();}
  catch(e){setError(e.message)}finally{setBusy(false)}
 };
 const assign=async(truck,driverId)=>{
  setBusy(true);setError('');setMessage('');
  try {await api('/admin/trucks/'+truck.id+'/assignment',{method:'PUT',body:JSON.stringify({driverId:driverId||null})});setChoices({});setMessage(driverId?'Truck assigned to rider.':'Truck unassigned.');await onChanged();}
  catch(e){setError(e.message)}finally{setBusy(false)}
 };
 const open=truck=>{setError('');setMessage('');setEditing(truck?.id??'new');setForm(truck?{plate:truck.plate,model:truck.model,vehicleType:truck.vehicle_type||'',vehicleSize:truck.vehicle_size||''}:emptyTruck)};
 return <>
  <div className="page-heading"><div><div className="eyebrow"><span/> ADMINISTRATION</div><h1>Manage trucks</h1><p>Add trucks and assign them to riders before creating trips.</p></div><button className="primary" disabled={busy} onClick={()=>open()}><Plus size={18}/> Add truck</button></div>
  {error&&<div className="alert error" role="alert">{error}</div>}{message&&<div className="alert" role="status">{message}</div>}
  {editing&&<section className="panel fleet-create"><h2>{editing==='new'?'Add truck':'Edit '+form.plate}</h2><form onSubmit={save}><label>Plate number<input required readOnly={editing!=='new'} maxLength={30} value={form.plate} onChange={e=>setForm({...form,plate:e.target.value})}/></label><label>Truck model<input required maxLength={100} placeholder="e.g. Isuzu N-Series" value={form.model} onChange={e=>setForm({...form,model:e.target.value})}/></label><label>Vehicle type<input required maxLength={50} placeholder="e.g. Closed van or wing van" value={form.vehicleType} onChange={e=>setForm({...form,vehicleType:e.target.value})}/></label><label>Truck / vehicle size<input required maxLength={60} placeholder="e.g. 10F, 14F, or 20F" value={form.vehicleSize} onChange={e=>setForm({...form,vehicleSize:e.target.value})}/></label><div className="user-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setEditing(null)}>Cancel</button><button className="primary" disabled={busy}>Save truck</button></div></form></section>}
  <section className="board"><div className="board-heading"><div><h2>Trucks <span className="count">{data.trucks.length}</span></h2><p>Each rider can have one truck. The saved truck is used when assigning a trip.</p></div><button className="refresh" disabled={busy} onClick={onChanged}><RefreshCw size={15}/> Refresh</button></div><div className="table-wrap"><table className="responsive-records" role="table" aria-label="Trucks"><thead><tr><th>PLATE</th><th>MODEL</th><th>VEHICLE TYPE</th><th>SIZE</th><th>STATUS</th><th>ASSIGNED RIDER</th><th>ACTIONS</th></tr></thead><tbody>{data.trucks.map(truck=>{
   const selected=choices[truck.id]??String(truck.assigned_driver_id||'');
   const currentRider=data.drivers.find(d=>d.id===truck.assigned_driver_id);
   const locked=!!truck.busy||!!currentRider?.busy;
   return <tr key={truck.id}><td data-label="Plate"><strong>{truck.plate}</strong></td><td data-label="Model">{truck.model}</td><td data-label="Vehicle type">{truck.vehicle_type||'—'}</td><td data-label="Size">{truck.vehicle_size||'—'}</td><td data-label="Status">{truck.busy?'On trip':truck.assigned_driver_id?'Assigned':'Unassigned'}</td><td data-label="Assigned rider"><label className="fleet-rider"><span className="sr-only">Rider for {truck.plate}</span><select aria-label={'Rider for '+truck.plate} disabled={busy||locked} value={selected} onChange={e=>setChoices({...choices,[truck.id]:e.target.value})}><option value="">Unassigned</option>{data.drivers.filter(d=>d.id===truck.assigned_driver_id||(!d.busy&&!d.assigned_truck_id)).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></td><td data-label=""><div className="user-actions"><button className="secondary" disabled={busy} onClick={()=>open(truck)}>Edit details</button><button className="secondary" disabled={busy||locked||selected===String(truck.assigned_driver_id||'')} onClick={()=>assign(truck,selected)}>Save assignment</button></div>{locked&&<small>Complete active trips to change.</small>}</td></tr>
  })}</tbody></table>{!data.trucks.length&&<div className="empty"><strong>No trucks yet</strong><p>Add a truck to assign it to a rider.</p></div>}</div></section>
 </>;
}
