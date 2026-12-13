import {TrucksPage} from './fleet.jsx';
import {DashboardStatistics,TripCharts} from './statistics.jsx';
﻿import React, {useEffect,useId,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {LayoutDashboard, Truck, MessageSquareText, Plus, Search, ArrowUpRight, ChevronRight, ChevronDown, Package, Clock3, CircleCheck, Route, X, Send, MapPin, CalendarDays, UserRound, Box, ArrowRight, Radio, Menu, RefreshCw, Hash, Ticket} from 'lucide-react';
import {MapContainer, TileLayer, Marker, Tooltip, useMapEvents, useMap} from 'react-leaflet';
import L from 'leaflet';
import PhoneInput, {getCountryCallingCode} from 'react-phone-number-input';
import 'react-phone-number-input/style.css';
import 'leaflet/dist/leaflet.css';
import './style.css';
import {OperationsMonitoringPage,TripReports} from './safety.jsx';
import {DriverLocation,LocationLink,useDriverLocation} from './driver-location.jsx';
import logo from './assets/ehncorlogo.png';
import {BillingPage, OfficeApp} from './billing.jsx';
import {activeStatuses,tripActions,DeliveryAlerts,VerifyDelivery,ReportsPage,SmsHistoryPage} from './operations.jsx';

const apiBase=(import.meta.env.VITE_API_URL || '').replace(/\/$/,'');
const api=async (url,options={})=>{const r=await fetch(apiBase+'/api'+url,{credentials:'include',headers:{'Content-Type':'application/json'},...options}); const data=await r.json(); if(!r.ok) { if(r.status===401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('session-expired')); throw new Error(data.error||'Something went wrong'); } return data};
const date=(value,withTime=false)=>value ? new Date(value.replace(' ','T')).toLocaleString('en-PH',withTime?{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}:{month:'short',day:'numeric',year:'numeric'}) : '—';
const statusClass=s=>s.toLowerCase().replace(/\s/g,'-');
function Sidebar({workspace,children}) {
 const [open,setOpen]=useState(false), buttonRef=useRef(null), sidebarRef=useRef(null), menuId=useId();
 useEffect(()=>{
  const media=window.matchMedia('(max-width: 1000px)');
  const handleChange=()=>{if(!media.matches)setOpen(false)};
  media.addEventListener('change',handleChange);
  return()=>media.removeEventListener('change',handleChange);
 },[]);
 useEffect(()=>{
  if(!open)return;
  const previousOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  buttonRef.current?.focus();
  const handleKeyDown=e=>{
   if(e.key==='Escape'){setOpen(false);buttonRef.current?.focus();return}
   if(e.key!=='Tab')return;
   const focusable=[buttonRef.current,...sidebarRef.current.querySelectorAll('button:not(:disabled), a[href]')].filter(Boolean);
   const first=focusable[0],last=focusable[focusable.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  };
  document.addEventListener('keydown',handleKeyDown);
  return()=>{document.body.style.overflow=previousOverflow;document.removeEventListener('keydown',handleKeyDown)};
 },[open]);
 return <><button ref={buttonRef} type="button" className={'menu-toggle'+(open?' is-open':'')} aria-label={open?'Close menu':'Open menu'} aria-expanded={open} aria-controls={menuId} onClick={()=>setOpen(value=>!value)}><span/><span/><span/></button>{open&&<div className="sidebar-backdrop" aria-hidden="true" onClick={()=>{setOpen(false);buttonRef.current?.focus()}}/>}<aside id={menuId} ref={sidebarRef} className={'sidebar'+(open?' sidebar-open':'')}><div className="brand"><img src={logo} alt="Ehncor"/><small>{workspace} WORKSPACE</small></div><div className="side-label">WORKSPACE</div><div className="sidebar-content" onClick={e=>{if(e.target.closest('nav button')&&!e.target.closest('button').disabled){setOpen(false);buttonRef.current?.focus()}}}>{children}</div></aside></>;
}
function Badge({status}){return <span className={'badge '+statusClass(status)}><i/>{status}</span>}
function Modal({title,subtitle,onClose,children}){return <div className="overlay" onMouseDown={onClose}><section className="modal" onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={19}/></button></div>{children}</section></div>}
const pinIcon=L.divIcon({className:'map-pin-icon',html:'<span></span>',iconSize:[26,34],iconAnchor:[13,34]});
function MapClick({onPick}){useMapEvents({click:e=>onPick({lat:e.latlng.lat,lng:e.latlng.lng})});return null}
function MapMove({position}){const map=useMap();useEffect(()=>{if(position)map.setView([position.lat,position.lng],16)},[map,position]);return null}
let lastMapSearch=0;
const distanceKm=(a,b,c,d)=>{const rad=x=>x*Math.PI/180,dl=rad(c-a),dn=rad(d-b),h=Math.sin(dl/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(dn/2)**2;return 12742*Math.asin(Math.min(1,Math.sqrt(h)))};
const nearbyDrivers=(drivers,trip)=>drivers.filter(d=>!d.busy&&!d.unavailable&&!d.vehicle_reserved&&d.vehicle_type?.trim()&&d.vehicle_model?.trim()&&d.vehicle_plate?.trim()).map(d=>({...d,distance:trip?.pickup_lat!=null&&trip?.pickup_lng!=null&&d.location_recent&&d.latitude!=null&&d.longitude!=null?distanceKm(trip.pickup_lat,trip.pickup_lng,d.latitude,d.longitude):null})).sort((a,b)=>(a.distance??Infinity)-(b.distance??Infinity));
function LocationField({label,value,position,onChange}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[results,setResults]=useState([]),[message,setMessage]=useState(''),[center,setCenter]=useState(null),[searching,setSearching]=useState(false);
 const lookupRef=useRef(0),timerRef=useRef(null);
 useEffect(()=>()=>{lookupRef.current++;clearTimeout(timerRef.current)},[]);
 const pick=point=>{const id=++lookupRef.current;clearTimeout(timerRef.current);onChange('',point);setMessage('Looking up address...');const delay=Math.max(1000,1000-(Date.now()-lastMapSearch));timerRef.current=setTimeout(async()=>{lastMapSearch=Date.now();try{const response=await fetch('https://nominatim.openstreetmap.org/reverse?format=json&lat='+point.lat+'&lon='+point.lng);if(!response.ok)throw new Error();const place=await response.json();if(id!==lookupRef.current)return;if(!place.display_name)throw new Error();onChange(place.display_name.slice(0,200),point);setMessage('Address filled in. You can edit it if needed.')}catch{if(id===lookupRef.current)setMessage('Could not find an address. Please enter it above.')}},delay)};
 const search=async()=>{if(!query.trim()||searching)return;if(Date.now()-lastMapSearch<1000){setMessage('Please wait a moment before searching again.');return}lastMapSearch=Date.now();setSearching(true);setMessage('');try{const response=await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=5&q='+encodeURIComponent(query));if(!response.ok)throw new Error();const data=await response.json();setResults(data);if(!data.length)setMessage('No places found. Try another search or move the map.')}catch{setMessage('Search is unavailable. You can still choose a point on the map.')}finally{setSearching(false)}};
 return <div className="location-field"><label>{label}<input required maxLength={200} placeholder={label==='Pickup location'?'e.g. Manila, Metro Manila':'e.g. Calamba, Laguna'} value={value} onChange={e=>{lookupRef.current++;clearTimeout(timerRef.current);onChange(e.target.value,position)}}/></label><button type="button" className="map-toggle" onClick={()=>setOpen(!open)}><MapPin size={15}/> {position?'Edit map pin':'Choose on map'}</button>{position&&<span className="pin-status">Pin set ? {position.lat.toFixed(5)}, {position.lng.toFixed(5)}</span>}{open&&<div className="map-picker"><div className="map-search"><input aria-label={'Search map for '+label.toLowerCase()} placeholder="Search a place or address" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();search()}}}/><button type="button" className="secondary" disabled={searching} onClick={search}>{searching?'Searching?':'Search'}</button></div>{results.length>0&&<div className="map-results">{results.map(item=><button type="button" key={item.place_id} onClick={()=>{const point={lat:Number(item.lat),lng:Number(item.lon)};setCenter(point);lookupRef.current++;clearTimeout(timerRef.current);setMessage('');onChange(item.display_name.slice(0,200),point);setResults([])}}>{item.display_name}</button>)}</div>}{message&&<p className="map-help" role="status">{message}</p>}<p className="map-help">Click the map to place or move the pin. The address will fill in automatically.</p><MapContainer center={position?[position.lat,position.lng]:[14.5995,120.9842]} zoom={position?16:11} scrollWheelZoom={true} className="location-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/><MapClick onPick={pick}/><MapMove position={center}/>{position&&<Marker position={[position.lat,position.lng]} icon={pinIcon}/>}</MapContainer><button type="button" className="map-toggle" onClick={()=>setOpen(false)}>Done</button></div>}</div>
}
function CountrySelect({value,onChange,options,disabled,readOnly}){
 return <select aria-label="Country calling code" className="country-code-select" value={value||''} disabled={disabled||readOnly} onChange={e=>onChange(e.target.value||undefined)}>{options.filter(option=>option.value).map(option=><option key={option.value} value={option.value}>{option.value} +{getCountryCallingCode(option.value)} - {option.label}</option>)}</select>;
}
function ContactField({label,value,onChange,required=false}){
 const id=useId();
 return <div className="contact-field"><label htmlFor={id}>{label}</label><PhoneInput id={id} countrySelectComponent={CountrySelect} international={false} defaultCountry="PH" countryCallingCodeEditable={false} value={value||undefined} onChange={number=>onChange(number||'')} required={required} autoComplete="tel" placeholder="Phone number"/></div>;
}
function PasswordField({label,value,onChange,autoComplete='new-password',placeholder,required=true}){
 const [visible,setVisible]=useState(false), id=useId();
 return <div className="password-field"><label htmlFor={id}>{label}</label><div className="password-input"><input id={id} required={required} type={visible?'text':'password'} minLength={8} maxLength={128} autoComplete={autoComplete} placeholder={placeholder} value={value} onChange={onChange}/><button type="button" aria-label={(visible?'Hide ':'Show ')+label.toLowerCase()} aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?'Hide':'Show'}</button></div></div>;
}
function UsersPage({onChanged}) {
 const [users,setUsers]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState(''),[editing,setEditing]=useState(null),[form,setForm]=useState({name:'',email:'',role:'driver',password:'',confirmation:''}),[busy,setBusy]=useState(false);
 const load=async()=>{try{setUsers((await api('/admin/users')).users);setError('')}catch(e){setError(e.message)}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const open=user=>{setError('');setMessage('');setEditing(user||'new');setForm({name:user?.name||'',email:user?.email||'',role:user?.role||'driver',password:'',confirmation:''})};
 const save=async e=>{e.preventDefault();setError('');if(form.password!==form.confirmation){setError('Passwords do not match.');return}setBusy(true);try{await api('/admin/users'+(editing==='new'?'':'/'+editing.id),{method:editing==='new'?'POST':'PUT',body:JSON.stringify(form)});setEditing(null);setMessage(editing==='new'?'User created.':'User updated.');await load();onChanged()}catch(err){setError(err.message)}finally{setBusy(false)}};
 const remove=async user=>{if(!window.confirm('Delete '+user.name+'? Their account and sessions will be removed. Driver history will be kept as a simulator record.'))return;setBusy(true);setError('');setMessage('');try{await api('/admin/users/'+user.id,{method:'DELETE'});setMessage('User deleted.');await load();onChanged()}catch(err){setError(err.message)}finally{setBusy(false)}};
 return <><div className="page-heading"><div><div className="eyebrow"><span/> ADMINISTRATION</div><h1>Manage users</h1><p>Create and manage driver, dispatcher, and office staff accounts.</p></div><button className="primary" onClick={()=>open(null)}><Plus size={18}/> Add user</button></div>
 {error&&!editing&&<div className="alert error" role="alert">{error}</div>}{message&&<div className="alert" role="status">{message}</div>}
 <section className="board"><div className="board-heading"><div><h2>Users <span className="count">{users.length}</span></h2><p>Driver, dispatcher, and office staff accounts</p></div><button className="refresh" onClick={load}><RefreshCw size={15}/> Refresh</button></div><div className="table-wrap"><table className="users-table"><thead><tr><th>NAME</th><th>EMAIL</th><th>ROLE</th><th>CREATED</th><th>ACTIONS</th></tr></thead><tbody>{users.map(item=><tr key={item.id}><td><strong>{item.name}</strong></td><td>{item.email}</td><td>{item.role==='office_staff'?'Office staff':item.role==='driver'?'Driver':'Dispatcher'}</td><td>{date(item.created_at)}</td><td><div className="user-actions"><button className="secondary" disabled={busy} onClick={()=>open(item)}>Edit</button><button className="secondary user-delete" disabled={busy} onClick={()=>remove(item)}>Delete</button></div></td></tr>)}</tbody></table>{!users.length&&<div className="empty"><strong>{loading?'Loading users...':'No users yet'}</strong><p>Add a driver, dispatcher, or office staff member to get started.</p></div>}</div></section>
 {editing&&<Modal title={editing==='new'?'Add user':'Edit user'} subtitle={editing==='new'?'Create a driver, dispatcher, or office staff member account.':'Update account details or reset the password.'} onClose={()=>{if(!busy){setEditing(null);setError('')}}}><form className="modal-form" onSubmit={save}><label>Full name<input required maxLength={100} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Email address<input required type="email" maxLength={190} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>Role<select disabled={editing!=='new'} value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="driver">Driver</option><option value="dispatcher">Dispatcher</option><option value="office_staff">Office staff</option></select></label><PasswordField label={editing==='new'?'Password':'New password (leave blank to keep current password)'} required={editing==='new'} value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/><PasswordField label="Confirm password" required={!!form.password} value={form.confirmation} onChange={e=>setForm({...form,confirmation:e.target.value})}/>{editing!=='new'&&<div className="hint">Resetting the password signs this user out of all sessions.</div>}{error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>{setEditing(null);setError('')}} disabled={busy}>Cancel</button><button className="primary" disabled={busy}>{editing==='new'?'Create user':'Save changes'}</button></div></form></Modal>}</>;
}
const tripMapIcon=color=>L.divIcon({className:'trip-marker',html:'<span style="background:'+color+'"></span>',iconSize:[20,20],iconAnchor:[10,10]});
const pickupIcon=tripMapIcon('#6c58a5'), destinationIcon=tripMapIcon('#b7d900'), driverIcon=tripMapIcon('#1d76c0');
function TripMapBounds({points}) { const map=useMap(); const key=points.map(p=>p.join(',')).join(';'); useEffect(()=>{if(points.length===1)map.setView(points[0],14);else if(points.length>1)map.fitBounds(points,{padding:[35,35],maxZoom:15})},[map,key]); return null }
function TripMapResize() { const map=useMap(); useEffect(()=>{const observer=new ResizeObserver(()=>map.invalidateSize());observer.observe(map.getContainer());map.invalidateSize();return()=>observer.disconnect()},[map]); return null }
function TripProgress({status}) {
 const stages=['Queued','Assigned','Accepted','In transit','Arrived','Delivery reported','Delivered'];
 const current=status==='Delayed'?3:Math.max(0,stages.indexOf(status));
 return <section className="trip-progress" aria-label="Trip progress"><div className="trip-progress-heading"><div><h2>Trip progress</h2><p>{status==='Delayed'?'The driver reported a delay.':status==='Delivered'?'Delivery verified.':'Progress updates as the trip moves forward.'}</p></div><Badge status={status}/></div><ol className="progress-steps">{stages.map((stage,index)=><li key={stage} className={(index<current?'done':index===current?'current':'upcoming')+(status==='Delayed'&&index===3?' is-delayed':'')} aria-current={index===current?'step':undefined}><span className="progress-dot">{index<current?'\u2713':index+1}</span><span className="progress-label">{stage}</span></li>)}</ol></section>;
}
const tripUpdateLabel=(action,status)=>({ACCEPT:'Accept trip',START:status==='Delayed'?'Resume trip':'Start trip',DELAY:'Report delay',ARRIVED:'Report arrival',DELIVERED:'Report delivery'})[action];

function DriverSmsInstructions({trip,gatewayPhone}) {
 const examples=[
  ['ACCEPT','Acknowledge an assigned trip.'],
  ['START','Start an assigned or accepted trip, or resume after a delay.'],
  ['DELAY','Report a delay while in transit.'],
  ['ARRIVED','Report arrival while in transit or delayed.'],
  ['DELIVERED','Report delivery after starting the trip; dispatch must verify it.']
 ];
 const available=tripActions(trip.status);
 return <aside className="sms-instructions" aria-label="Driver SMS instructions">
  <h3>Text dispatch</h3>
  {gatewayPhone?<a className="secondary sms-launch" href={'sms:'+gatewayPhone}><MessageSquareText size={16}/> Open phone SMS · {gatewayPhone}</a>:<p>Open your phone’s Messages app and use the SMS number dispatch gave you.</p>}
  <p>Send from your registered primary or second number. For trip updates, include the trip code and command.</p>
  <dl>{examples.map(([command,description])=><div key={command}><dt><code>{trip.code} {command}</code>{available.includes(command)&&<span className="sms-command-available">Available now</span>}</dt><dd>{description}</dd></div>)}</dl>
 </aside>;
}

function TripConversation({trip,messages,role,simulator,gatewayPhone,onSend}) {
 const [message,setMessage]=useState(''),[contact,setContact]=useState('primary'),[sendMode,setSendMode]=useState('chat');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const logRef=useRef(null),inputRef=useRef(null),followLatest=useRef(true);
 const latestMessage=messages.at(-1)?.id;
 const driverView=simulator||role==='driver';
 const driverChat=role==='driver'&&!simulator;
 const active=activeStatuses.includes(trip.status);
 const actions=simulator||driverChat?tripActions(trip.status):[];
 useEffect(()=>{
  if(followLatest.current&&logRef.current) logRef.current.scrollTop=logRef.current.scrollHeight;
 },[latestMessage,messages.length]);
 const send=async event=>{
  event.preventDefault();
  if(!message.trim()||busy) return;
  setBusy(true);setError('');followLatest.current=true;
  try{await onSend({message,contact,sendMode});setMessage('')}catch(error){setError(error.message)}finally{setBusy(false)}
 };
 const sendUpdate=async action=>{
  if(busy) return;
  setBusy(true);setError('');followLatest.current=true;
  try{await onSend({action})}catch(error){setError(error.message)}finally{setBusy(false)}
 };
 return <section className="trip-chat">
  <div className="trip-chat-header">
   <div className="chat-avatar"><MessageSquareText size={19}/></div>
   <div><h2>{driverView?'Dispatch':trip.driver_name||'Driver'}</h2><p>{simulator?'Simulated SMS':'Trip conversation'} · {trip.code}</p></div>
   <span className="chat-live">Updates every 10 seconds</span>
  </div>
  {driverChat&&active&&<div className="driver-chat-mode" role="group" aria-label="Chat method">
   <button type="button" className="secondary" aria-pressed={sendMode==='chat'} onClick={()=>setSendMode('chat')}>Online chat</button>
   <button type="button" className="secondary" aria-pressed={sendMode==='sms'} onClick={()=>setSendMode('sms')}>SMS</button>
  </div>}
  <div className="chat-messages" ref={logRef} role="log" aria-label={simulator?'SMS conversation':'Trip conversation'} tabIndex={0} onScroll={event=>{
   const log=event.currentTarget;followLatest.current=log.scrollHeight-log.clientHeight-log.scrollTop<36;
  }}>
   {messages.length?messages.map(item=>{
    const mine=driverView?item.direction==='Incoming':item.direction==='Outgoing';
    const channel=item.source==='Simulator'?'Simulated':item.result==='In-app'?'Online':'SMS';
    return <div className={'chat-message '+(mine?'chat-mine':'chat-theirs')} key={item.id}>
     <div className="chat-sender">{mine?'You':driverView?'Dispatch':trip.driver_name||'Driver'}</div>
     <div className="chat-bubble">{item.body}</div>
     <div className="chat-meta">{date(item.created_at,true)} · {channel}{item.result&&item.result!=='In-app'?' · '+item.result:''}</div>
    </div>;
   }):<div className="chat-empty"><MessageSquareText size={24}/><strong>No messages yet</strong><p>Messages for this trip will appear here.</p></div>}
  </div>
  {active?(driverChat&&sendMode==='sms'?<DriverSmsInstructions trip={trip} gatewayPhone={gatewayPhone}/>:<form className="chat-compose" onSubmit={send}>
   {error&&<p className="form-error" role="alert">{error}</p>}
   {driverChat&&<p className="online-chat-help">Send messages and trip updates using Wi-Fi or mobile data.</p>}
   {actions.length>0&&<div className="simulator-commands" role="group" aria-label={simulator?'Trip update shortcuts':'Online trip updates'}>{actions.map(action=>
    <button type="button" className="secondary" disabled={busy} key={action} onClick={()=>{if(driverChat) sendUpdate(action);else {setMessage(trip.code+' '+action);inputRef.current?.focus()}}}>{driverChat?tripUpdateLabel(action,trip.status):action}</button>
   )}</div>}
   {!driverView&&<label className="chat-contact">Delivery method<select value={sendMode} onChange={e=>setSendMode(e.target.value)}><option value="chat">Online chat</option><option value="sms">Send real SMS</option></select></label>}
   {!driverView&&sendMode==='sms'&&<label className="chat-contact">Send to<select value={contact} onChange={e=>setContact(e.target.value)}><option value="primary">Primary: {trip.driver_phone||'Not provided'}</option>{trip.driver_secondary_phone&&<option value="secondary">Second: {trip.driver_secondary_phone}</option>}</select></label>}
   <div className="chat-input-row">
    <textarea ref={inputRef} aria-label="Text message" required maxLength={500} rows="2" value={message} onChange={e=>setMessage(e.target.value)} placeholder={driverView?'Write a message to dispatch':'Write a message to the driver'}/>
    <button className="primary" disabled={busy||!message.trim()}>{busy?'Sending…':simulator||sendMode==='sms'?'Send SMS':'Send message'} <Send size={16}/></button>
   </div>
  </form>):<div className="chat-note">This trip is no longer active.</div>}
 </section>;
}

function TripMap({trip}) {
 const points=[{label:'Pickup',lat:trip.pickup_lat,lng:trip.pickup_lng,icon:pickupIcon},{label:'Destination',lat:trip.destination_lat,lng:trip.destination_lng,icon:destinationIcon},{label:'Driver',lat:trip.driver_latitude,lng:trip.driver_longitude,icon:driverIcon}].filter(point=>point.lat!=null&&point.lng!=null);
 return <section className="trip-map-panel"><div className="trip-map-header"><div><h2>Trip map</h2><p>{trip.driver_location_updated_at?'Driver location updated '+date(trip.driver_location_updated_at,true):'Waiting for a driver location.'}</p></div><Badge status={trip.status}/></div><div className="trip-overview"><div className="trip-map"><MapContainer center={points.length?[points[0].lat,points[0].lng]:[14.5995,120.9842]} zoom={points.length?12:6} scrollWheelZoom={false} className="trip-map-canvas"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/><TripMapResize/><TripMapBounds points={points.map(p=>[p.lat,p.lng])}/>{points.map(p=><Marker key={p.label} position={[p.lat,p.lng]} icon={p.icon}><Tooltip>{p.label}</Tooltip></Marker>)}</MapContainer></div><aside className="trip-driver"><div className="trip-driver-heading"><div className="trip-driver-avatar"><UserRound size={17}/></div><div><span>ASSIGNED DRIVER</span><strong>{trip.driver_name||'Unassigned'}</strong></div></div><dl><div><dt>Primary phone</dt><dd>{trip.driver_phone||'Not provided'}</dd></div>{trip.driver_secondary_phone&&<div><dt>Second phone</dt><dd>{trip.driver_secondary_phone}</dd></div>}<div><dt>Vehicle</dt><dd>{[trip.driver_vehicle_type,trip.truck_model].filter(Boolean).join(' - ')||'Not assigned'}</dd></div><div><dt>Plate number</dt><dd>{trip.truck_plate||'Not assigned'}</dd></div></dl></aside></div><div className="trip-map-legend"><span><i className="pickup-dot"/>Pickup</span><span><i className="destination-dot"/>Destination</span><span><i className="driver-dot"/>Driver</span><small>Shows the latest reported driver position.</small></div></section>;
}

function TripSmsPage({tripId,role,onBack,simulator=false,onChanged}) {
 const [details,setDetails]=useState(null),[messages,setMessages]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const trip=details?.trip;
 const requestId=useRef(0);
 const load=async()=>{
  const id=++requestId.current;
  try {
   const [details,log]=await Promise.all([api('/trips/'+tripId),api('/trips/'+tripId+'/messages')]);
   if(id===requestId.current){setDetails(details);setMessages(log.messages);setError('')}
  } catch(error){if(id===requestId.current)setError(error.message)}
  finally{if(id===requestId.current)setLoading(false)}
 };
 useEffect(()=>{
  load();const timer=setInterval(load,10000);
  return()=>{clearInterval(timer);requestId.current++};
 },[tripId]);
 const send=async({message,contact,sendMode,action})=>{
  const path=simulator?'/messages':'/trips/'+tripId+(role!=='driver'&&sendMode==='sms'?'/sms':'/chat');
  try {
   await api(path,{method:'POST',body:JSON.stringify(simulator?{tripId,message}:{message,contact,action})});
  } finally {
   await load();
  }
  if(simulator||action) onChanged?.();
 };
 const conversation=trip&&<TripConversation key={'conversation-'+trip.id} trip={trip} messages={messages} role={role} simulator={simulator} gatewayPhone={details.smsGatewayPhone} onSend={send}/>;
 return <>
  <div className="page-heading trip-page-heading">
   <div><h1>{trip?.code||(simulator?'SMS simulator':'Trip SMS')}</h1>
    <p>{trip?trip.pickup+' to '+trip.destination:loading?'Loading trip details…':'Trip details unavailable.'}</p>
    {simulator&&trip&&<p>Simulating SMS as {trip.driver_name||'the assigned driver'}</p>}
   </div>
   <button className="secondary" onClick={onBack}>{simulator?'Change trip':'Back to trips'}</button>
  </div>
  {error&&<div className="alert error" role="alert">{error}<button onClick={load}>Retry</button></div>}
  {trip&&<>
   {simulator?<><div className="simulator-status"><Badge status={trip.status}/></div>{conversation}</>:<>
    <TripProgress status={trip.status}/>
    {role==='driver'&&conversation}
    <TripReports key={'reports-'+trip.id} api={api} trip={trip} role={role}/>
    {role!=='driver'&&trip.status==='Delivery reported'&&<VerifyDelivery trip={trip} api={api} onVerified={load}/>}
    <TripMap trip={trip}/>
    {role!=='driver'&&conversation}
   </>}
  </>}
 </>;
}

function SmsSimulator({trips,role,onChanged,loading}) {
 const [tripId,setTripId]=useState(''),[open,setOpen]=useState(false);
 const assigned=trips.filter(trip=>trip.driver_id);
 if(open) return <TripSmsPage key={tripId} tripId={tripId} role={role} simulator onChanged={onChanged} onBack={()=>setOpen(false)}/>;
 return <>
  <div className="page-heading"><div><h1>SMS simulator</h1><p>Choose a trip to simulate the driver’s SMS conversation with dispatch.</p></div></div>
  <section className="panel sms-trip-picker">
   <form onSubmit={event=>{event.preventDefault();setOpen(true)}}>
    <label>Trip<select required value={tripId} onChange={event=>setTripId(event.target.value)} disabled={!assigned.length}>
     <option value="">Select a trip</option>
     {assigned.map(trip=><option value={trip.id} key={trip.id}>{trip.code} · {trip.pickup} to {trip.destination} ({trip.status})</option>)}
    </select></label>
    {assigned.length?<button className="primary" disabled={!assigned.some(trip=>String(trip.id)===tripId)}>Open chat <MessageSquareText size={16}/></button>:<p className="chat-note">{loading?'Loading trips…':role==='driver'?'Your assigned trips will appear here.':'Assign a driver to a trip to open its conversation.'}</p>}
   </form>
  </section>
 </>;
}

const tripLogFields=[['customerName','Customer name'],['callerName','Caller name']];
const emptyTrip={pickup:'',destination:'',cargo:'',deadline:'',pickupPoint:null,destinationPoint:null,customerName:'',callerName:'',scheduledAt:''};
function App({user,onLogout}){
 const [tripSmsId,setTripSmsId]=useState(null);
 const [data,setData]=useState({trips:[],drivers:[],trucks:[],messages:[]}),[page,setPage]=useState('board'),[filter,setFilter]=useState('All trips'),[search,setSearch]=useState(''),[modal,setModal]=useState(null),[detail,setDetail]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[form,setForm]=useState(emptyTrip),[assignment,setAssignment]=useState({driverId:''}),[busy,setBusy]=useState(false),[dispatcher,setDispatcher]=useState({name:'',email:'',password:''}),[dispatcherConfirmation,setDispatcherConfirmation]=useState('');
 const refresh=async()=>{try{setData(await api('/dashboard'));setError('')}catch(e){setError(e.message)}finally{setLoading(false)}};
 useEffect(()=>{refresh();const timer=setInterval(refresh,10000);return()=>clearInterval(timer)},[]);
 const openTrip=async id=>{try{const [result,dashboard]=await Promise.all([api('/trips/'+id),api('/dashboard')]);setData(dashboard);if(result.trip.status!=='Queued'&&result.trip.driver_id){setTripSmsId(id);setPage('trip-sms');setNotice('');return}const nearest=nearbyDrivers(dashboard.drivers,result.trip).find(d=>d.distance!=null);setAssignment({driverId:nearest?String(nearest.id):''});setDetail(result);setNotice('');setModal('detail')}catch(e){setError(e.message)}};
 const submit=async (e,fn)=>{e.preventDefault();setBusy(true);setNotice('');try{await fn();await refresh()}catch(err){setNotice(err.message)}finally{setBusy(false)}};
 const editTrip=t=>{setDetail({trip:t});setForm({customerName:t.customer_name||'',callerName:t.caller_name||'',scheduledAt:t.scheduled_at?.replace(' ','T').slice(0,16)||'',pickup:t.pickup,destination:t.destination,cargo:t.cargo,deadline:t.deadline.replace(' ','T').slice(0,16),pickupPoint:t.pickup_lat!=null&&t.pickup_lng!=null?{lat:t.pickup_lat,lng:t.pickup_lng}:null,destinationPoint:t.destination_lat!=null&&t.destination_lng!=null?{lat:t.destination_lat,lng:t.destination_lng}:null});setNotice('');setModal('edit')};
 const deleteTrip=t=>{setDetail({trip:t});setNotice('');setModal('delete')};
 const saveTrip=e=>submit(e,async()=>{await api('/trips/'+detail.trip.id,{method:'PUT',body:JSON.stringify(form)});setModal(null);setNotice('Trip updated successfully.')});
 const removeTrip=e=>submit(e,async()=>{await api('/trips/'+detail.trip.id,{method:'DELETE'});setModal(null);setNotice('Trip deleted.')});
 const create=e=>submit(e,async()=>{const {bookingNumber,tripTicket}=await api('/trips',{method:'POST',body:JSON.stringify(form)});setForm(emptyTrip);setModal(null);setNotice(`Trip created. Booking ${bookingNumber} · Ticket ${tripTicket}`);});
 const assign=e=>submit(e,async()=>{await api('/trips/'+detail.trip.id+'/assign',{method:'POST',body:JSON.stringify(assignment)});setAssignment({driverId:''});setModal(null);setNotice('Rider and vehicle assigned.');});
 const createDispatcher=e=>submit(e,async()=>{if(dispatcher.password!==dispatcherConfirmation) throw new Error('Passwords do not match.');await api('/admin/dispatchers',{method:'POST',body:JSON.stringify(dispatcher)});setDispatcher({name:'',email:'',password:''});setDispatcherConfirmation('');setModal(null);setNotice('Dispatcher account created.');});
 const counts={all:data.trips.length,queued:data.trips.filter(t=>t.status==='Queued').length,active:data.trips.filter(t=>activeStatuses.includes(t.status)).length,delivered:data.trips.filter(t=>t.status==='Delivered').length};
 const visible=data.trips.filter(t=>(filter==='All trips'||t.status===filter)&&[t.code,t.booking_number,t.trip_ticket,t.customer_name,t.caller_name,t.pickup,t.destination,t.driver_name,t.truck_plate].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
 return <div className="app"><Sidebar workspace="DISPATCH"><nav aria-label="Dispatch workspace"><button className={page==='board'?'active':''} onClick={()=>{setPage('board');setNotice('')}}><LayoutDashboard size={18}/> {user.role==='admin'?'Admin dashboard':'Dispatch board'} <ChevronRight className="nav-arrow" size={16}/></button><button className={page==='monitoring'?'active':''} onClick={()=>{setPage('monitoring');setNotice('')}}><Radio size={18}/> Operations monitoring</button><button className={page==='reports'?'active':''} onClick={()=>setPage('reports')}><Route size={18}/> Reports</button><button className={page==='history'?'active':''} onClick={()=>setPage('history')}><MessageSquareText size={18}/> SMS history</button><button className={page==='trips'?'active':''} title="My trips" onClick={()=>{setPage('trips');setNotice('');refresh()}}><Route size={18}/> My trips <ChevronRight className="nav-arrow" size={16}/></button><button className={page==='sms'?'active':''} onClick={()=>{setPage('sms');setNotice('')}}><MessageSquareText size={18}/> SMS simulator <ChevronRight className="nav-arrow" size={16}/></button>{user.role==='admin'&&<button className={page==='billing'?'active':''} onClick={()=>{setPage('billing');setNotice('')}}><Box size={18}/> Billing</button>}{user.role==='admin'&&<button className={page==='trucks'?'active':''} onClick={()=>{setPage('trucks');setNotice('');refresh()}}><Truck size={18}/> Manage trucks</button>}{user.role==='admin'&&<button className={page==='users'?'active':''} onClick={()=>{setPage('users');setNotice('')}}><UserRound size={18}/> Manage users <ChevronRight className="nav-arrow" size={16}/></button>}</nav><div className="sidebar-bottom"><div className="help-icon"><Radio size={18}/></div><strong>Everything in one place.</strong><p>Keep your deliveries moving, from pickup to drop-off.</p><div className="side-status"><span/> SYSTEM ONLINE</div></div></Sidebar>
 <main className="main"><header className="topbar"><div className="breadcrumb">Workspace <ChevronRight size={14}/> <strong>{page==='monitoring'?'Operations monitoring':page==='reports'?'Reports':page==='history'?'SMS history':page==='board'?(user.role==='admin'?'Admin dashboard':'Dispatch board'):page==='billing'?'Billing':page==='trucks'?'Manage trucks':page==='users'?'Manage users':page==='trips'?'My trips':page==='trip-sms'?'Trip chat':'SMS simulator'}</strong></div><div className="top-right"><span className="live-dot"/> Local workspace <span className="avatar">{user.name.charAt(0).toUpperCase()}</span><div className="profile"><strong>{user.name}</strong><small>{user.role.charAt(0).toUpperCase()+user.role.slice(1)}</small></div>{user.role==='admin'&&<button className="logout" onClick={()=>{setNotice('');setModal('dispatcher')}}>Create dispatcher</button>}<button className="logout" onClick={onLogout}>Sign out</button></div></header><div className="content">
 {error&&<div className="alert error">Cannot load workspace: {error} <button onClick={refresh}>Retry</button></div>}{notice&&<div className="alert">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={16}/></button></div>}
 {page!=='sms'&&<DeliveryAlerts trips={data.trips} onOpen={id=>{setTripSmsId(id);setPage('trip-sms')}}/>}{page==='monitoring'?<OperationsMonitoringPage api={api} role={user.role} onChanged={refresh} onOpen={id=>{setTripSmsId(id);setPage('trip-sms')}}/>:page==='reports'?<ReportsPage api={api}/>:page==='history'?<SmsHistoryPage api={api}/>:page==='billing'?<BillingPage api={api} user={user}/>:page==='trip-sms'?<TripSmsPage key={tripSmsId} tripId={tripSmsId} role={user.role} onBack={()=>{setPage('trips');refresh()}}/>:page==='trucks'?<TrucksPage api={api} data={data} onChanged={refresh}/>:page==='users'?<UsersPage onChanged={refresh}/>:['board','trips'].includes(page)?<><div className="page-heading"><div><div className="eyebrow"><span/> DISPATCH OVERVIEW</div><h1>{page==='trips'?'My trips':user.role==='admin'?'Admin dashboard':'Dispatch dashboard'}</h1><p>{page==='trips'?'Manage trips and assignments.':user.role==='admin'?'Monitor operations and manage your dispatch team.':'Monitor your deliveries and workspace.'}</p></div><button className="primary" onClick={()=>{setForm(emptyTrip);setNotice('');setModal('create')}}><Plus size={18}/> Create trip</button></div>
 {page==='board'&&<><div className="stats"><div className="stat"><div className="stat-top"><span>Total trips</span><div className="stat-icon neutral"><Package size={18}/></div></div><div className="stat-number">{counts.all.toString().padStart(2,'0')}</div><p>All trips in your workspace</p></div><div className="stat"><div className="stat-top"><span>Queued</span><div className="stat-icon amber"><Clock3 size={18}/></div></div><div className="stat-number">{counts.queued.toString().padStart(2,'0')}</div><p>Waiting for assignment</p></div><div className="stat"><div className="stat-top"><span>Active trips</span><div className="stat-icon blue"><Route size={18}/></div></div><div className="stat-number">{counts.active.toString().padStart(2,'0')}</div><p>Assigned, in transit or delayed</p></div><div className="stat"><div className="stat-top"><span>Delivered</span><div className="stat-icon green"><CircleCheck size={18}/></div></div><div className="stat-number">{counts.delivered.toString().padStart(2,'0')}</div><p>Successfully completed</p></div></div>
 {!loading&&<DashboardStatistics data={data} admin={user.role==='admin'}/>}{user.role==='admin'&&<section className="panel admin-summary"><div><h2>Team overview</h2><p>Accounts in your workspace</p></div><div className="team-counts"><span><strong>{data.accounts?.admin||0}</strong> Admins</span><span><strong>{data.accounts?.dispatcher||0}</strong> Dispatchers</span><span><strong>{data.accounts?.driver||0}</strong> Drivers</span><span><strong>{data.accounts?.office_staff||0}</strong> Office staff</span></div><button className="secondary" onClick={()=>{setNotice('');setPage('users')}}>Manage users</button></section>}<button className="secondary" onClick={()=>setPage('trips')}><Route size={15}/> View trips</button></>} {page==='trips'&&<section className="board"><div className="board-heading"><div><h2>All trips <span className="count">{counts.all}</span></h2><p>A complete view of your deliveries.</p></div><button className="refresh" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div><div className="toolbar"><div className="tabs">{['All trips','Queued','Assigned','Accepted','In transit','Delayed','Arrived','Delivery reported','Delivered'].map(f=><button key={f} className={filter===f?'selected':''} onClick={()=>setFilter(f)}>{f}</button>)}</div><label className="search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search trips..."/></label></div><div className="table-wrap"><table className="trips-table"><thead><tr><th>TRIP</th><th>ROUTE</th><th>DRIVER / VEHICLE</th><th>DEADLINE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{visible.map(t=><tr key={t.id} onClick={()=>openTrip(t.id)}><td data-label="Trip"><strong className="trip-code">{t.code}</strong>{t.booking_number&&<small>Booking {t.booking_number}{t.trip_ticket&&' · Ticket '+t.trip_ticket}</small>}<small>{date(t.scheduled_at||t.created_at,true)}</small></td><td data-label="Route" className="trip-route"><strong>{t.pickup} <ArrowRight className="route-arrow" size={14}/> {t.destination}</strong><small>{t.cargo}</small></td><td data-label="Driver / vehicle"><strong>{t.driver_name||'Unassigned'}</strong><small>{t.truck_plate||'No vehicle assigned'}</small></td><td data-label="Deadline"><strong>{date(t.deadline)}</strong><small>{new Date(t.deadline.replace(' ','T')).toLocaleTimeString('en-PH',{hour:'numeric',minute:'2-digit'})}</small></td><td data-label="Status"><Badge status={t.status}/></td><td data-label="Actions"><div className="user-actions"><button className="secondary" onClick={e=>{e.stopPropagation();editTrip(t)}}>Edit</button><button className="secondary user-delete" onClick={e=>{e.stopPropagation();deleteTrip(t)}}>Delete</button></div></td></tr>)}</tbody></table>{!visible.length&&<div className="empty"><div className="empty-icon"><Package size={23}/></div><strong>{loading?'Loading trips...':data.trips.length?'No trips found':'Your dispatch board is ready'}</strong><p>{data.trips.length?'Try a different search or filter.':'Create your first trip to start tracking deliveries.'}</p>{!data.trips.length&&!loading&&<button className="text-button" onClick={()=>{setForm(emptyTrip);setNotice('');setModal('create')}}>Create your first trip <ArrowRight size={15}/></button>}</div>}</div><div className="table-footer">Showing {visible.length} of {counts.all} trips <span>Click a trip to view details <ArrowUpRight size={14}/></span></div></section>}<div className="bottom-note"><span><span className="live-dot"/> Your dispatch workspace</span><span>EHNCOR &nbsp; / &nbsp; KEEPING CARGO CONNECTED</span></div></>:<SmsSimulator trips={data.trips} role={user.role} loading={loading} onChanged={refresh}/>}
 </div></main>
 {modal==='dispatcher'&&<Modal title="Create dispatcher" subtitle="Create an account for a dispatcher." onClose={()=>{setModal(null);setNotice('')}}><form onSubmit={createDispatcher} className="modal-form"><label>Full name<input required maxLength={100} value={dispatcher.name} onChange={e=>setDispatcher({...dispatcher,name:e.target.value})}/></label><label>Email address<input required type="email" maxLength={190} value={dispatcher.email} onChange={e=>setDispatcher({...dispatcher,email:e.target.value})}/></label><PasswordField label="Password" value={dispatcher.password} onChange={e=>setDispatcher({...dispatcher,password:e.target.value})}/><PasswordField label="Re-enter password" value={dispatcherConfirmation} onChange={e=>setDispatcherConfirmation(e.target.value)}/>{notice&&<div className="form-error" role="alert">{notice}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setModal(null)}>Cancel</button><button className="primary" disabled={busy}>Create dispatcher</button></div></form></Modal>}
 {(modal==='create'||modal==='edit')&&<Modal title={modal==='create'?'Create a trip':'Edit '+detail.trip.code} subtitle={modal==='create'?'The booking number and trip ticket are assigned when you save.':'Update trip details.'} onClose={()=>{setModal(null);setNotice('')}}>
  <form onSubmit={modal==='create'?create:saveTrip} className="modal-form">
   <div className="billing-fields">
    {modal==='edit'&&<><label>Booking number<input readOnly value={detail.trip.booking_number||'—'}/></label><label>Trip ticket<input readOnly value={detail.trip.trip_ticket||'—'}/></label></>}
    {tripLogFields.map(([key,label])=><label key={key}>{label}<input required maxLength={200} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}
   </div>
   <label>Scheduled trip date & time<input required type="datetime-local" value={form.scheduledAt} onChange={e=>setForm({...form,scheduledAt:e.target.value})}/></label>
   <LocationField label="Pickup location" value={form.pickup} position={form.pickupPoint} onChange={(value,point)=>setForm(f=>({...f,pickup:value,pickupPoint:point}))}/>
   <LocationField label="Destination" value={form.destination} position={form.destinationPoint} onChange={(value,point)=>setForm(f=>({...f,destination:value,destinationPoint:point}))}/>
   <label>Cargo details<textarea required maxLength={2000} rows="4" placeholder="Describe the items, quantity, weight, dimensions and any handling instructions." value={form.cargo} onChange={e=>setForm({...form,cargo:e.target.value})}/></label>
   <label>Delivery deadline<input required type="datetime-local" value={form.deadline} onChange={e=>setForm({...form,deadline:e.target.value})}/></label>
   {notice&&<div className="form-error">{notice}</div>}
   <div className="modal-actions"><button type="button" className="secondary" onClick={()=>setModal(null)}>Cancel</button><button className="primary" disabled={busy}>{modal==='create'?'Create trip':'Save changes'} <ArrowRight size={16}/></button></div>
  </form>
 </Modal>}
 {modal==='delete'&&detail&&<Modal title="Danger zone" subtitle={'Delete '+detail.trip.code} onClose={()=>{if(!busy){setModal(null);setNotice('')}}}><form className="modal-form" onSubmit={removeTrip}><div className="danger-zone"><h3>Permanently delete this trip?</h3><p>This removes the trip and its activity history. Its assignment will be removed. SMS and simulator messages are kept but will no longer be linked to the trip. This action cannot be undone.</p></div>{notice&&<div className="form-error" role="alert">{notice}</div>}<div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setModal(null)}>Cancel</button><button className="danger-button" disabled={busy}>{busy?'Deleting...':'Delete trip'}</button></div></form></Modal>}
 {modal==='detail'&&detail&&<Modal title={detail.trip.code} subtitle="Trip details and activity" onClose={()=>{setModal(null);setNotice('')}}><div className="detail"><div className="detail-status"><Badge status={detail.trip.status}/><span>Created {date(detail.trip.created_at,true)}</span></div><div className="route-card"><div><span>PICKUP</span><strong>{detail.trip.pickup}</strong><LocationLink lat={detail.trip.pickup_lat} lng={detail.trip.pickup_lng}/></div><ArrowRight size={18}/><div><span>DESTINATION</span><strong>{detail.trip.destination}</strong><LocationLink lat={detail.trip.destination_lat} lng={detail.trip.destination_lng}/></div></div><div className="detail-grid">
   <div><Hash size={16}/><span>Booking number<strong>{detail.trip.booking_number||'—'}</strong></span></div>
   <div><Ticket size={16}/><span>Trip ticket<strong>{detail.trip.trip_ticket||'—'}</strong></span></div>
   <div><Box size={16}/><span>Cargo<strong>{detail.trip.cargo}</strong></span></div><div><CalendarDays size={16}/><span>Deadline<strong>{date(detail.trip.deadline,true)}</strong></span></div><div><UserRound size={16}/><span>Driver<strong>{detail.trip.driver_name||'Unassigned'}</strong></span></div><div><Truck size={16}/><span>Vehicle<strong>{detail.trip.truck_plate||'Unassigned'}</strong></span></div></div>{detail.trip.status==='Queued'&&<form onSubmit={assign} className="assign-form"><h3>Assign this trip</h3><p className="map-help">{detail.trip.pickup_lat==null?"Set a pickup pin when creating a trip to suggest the nearest driver.":nearbyDrivers(data.drivers,detail.trip).some(d=>d.distance!=null)?"Nearest available driver is selected based on straight-line distance from a location shared within 30 minutes. You can choose another driver.":"No available driver has shared a recent location. Choose a driver manually."}</p><p className="map-help">The rider's admin-assigned truck will be used automatically. Riders without a saved truck use their complete profile vehicle details.</p><div className="assign-grid"><label>Available driver<select required value={assignment.driverId} onChange={e=>setAssignment({...assignment,driverId:e.target.value})}><option value="">Select driver</option>{nearbyDrivers(data.drivers,detail.trip).map(d=><option value={d.id} key={d.id}>{d.name}{d.vehicle_type?` - ${d.vehicle_type} (${d.vehicle_plate})`: ''}{d.distance!=null?` - ${d.distance.toFixed(1)} km away`:' - location unavailable'}</option>)}</select></label></div>{notice&&<div className="form-error">{notice}</div>}<button className="primary" disabled={busy}>Assign trip <ArrowRight size={16}/></button></form>}<h3 className="activity-title">Trip activity</h3><div className="timeline">{detail.history.map(h=><div className="history" key={h.id}><i/><div><strong>{h.event}</strong><p>{h.source} · {date(h.created_at,true)}</p></div></div>)}</div></div></Modal>}
 </div>
}
function SelfieField({form,setForm,hasSelfie=false}) {
 const [error,setError]=useState('');
 const select=event=>{const input=event.currentTarget,file=input.files?.[0];setForm(current=>({...current,selfie:''}));setError('');input.setCustomValidity('');if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){input.setCustomValidity('Choose a JPEG, PNG, or WebP image no larger than 2 MB.');setError(input.validationMessage);return}input.setCustomValidity('Please wait for the image to load.');const reader=new FileReader();reader.onload=()=>{setForm(current=>({...current,selfie:reader.result}));input.setCustomValidity('')};reader.onerror=()=>{input.setCustomValidity('Could not read the image. Please try again.');setError(input.validationMessage)};reader.readAsDataURL(file)};
 return <div className="selfie-field"><label>Selfie image<input type="file" accept="image/jpeg,image/png,image/webp" capture="user" required={!hasSelfie&&!form.selfie} onChange={select}/></label><p>Choose a clear photo of yourself (JPEG, PNG, or WebP, up to 2 MB).</p>{error&&<div className="form-error" role="alert">{error}</div>}{(form.selfie||hasSelfie)&&<img className="selfie-preview" src={form.selfie||apiBase+'/api/driver/selfie'} alt="Your selfie"/>}</div>;
}
function VehicleFields({form,setForm}) {
 return <><label>Vehicle type<select required value={form.vehicleType||''} onChange={e=>setForm({...form,vehicleType:e.target.value})}><option value="">Select vehicle type</option>{['Truck','Car','Van','Motorcycle','Other'].map(type=><option key={type} value={type}>{type}</option>)}</select></label>{form.vehicleType==='Other'&&<label>Specify vehicle type<input required maxLength={50} value={form.otherVehicleType||''} onChange={e=>setForm({...form,otherVehicleType:e.target.value})}/></label>}<label>Vehicle make and model<input required maxLength={100} placeholder="e.g. Toyota Hiace" value={form.vehicleModel||''} onChange={e=>setForm({...form,vehicleModel:e.target.value})}/></label><label>Plate number<input required maxLength={30} value={form.vehiclePlate||''} onChange={e=>setForm({...form,vehiclePlate:e.target.value})}/></label></>;
}
const profilePayload = form => ({...form,vehicleType:form.vehicleType==='Other'?(form.otherVehicleType||'').trim():form.vehicleType});
function DriverApp({user,onLogout}) {
 const [data,setData]=useState({trips:[],messages:[]}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [page,setPage]=useState('dashboard'),[tripSmsId,setTripSmsId]=useState(null);
 const [profile,setProfile]=useState({name:user.name,phone:'',secondaryPhone:'',vehicleType:'',vehicleModel:'',vehiclePlate:''}),[profileError,setProfileError]=useState('');
 const profileIncomplete=data.driverLinked&&(!data.driver.phone||!data.driver.vehicle_type||!data.driver.vehicle_model||!data.driver.vehicle_plate||!data.driver.has_selfie);
 const tracking=useDriverLocation(data.driverLinked&&!profileIncomplete,api);
 const profileInitialized=useRef(false);
 useEffect(()=>{const d=data.driver;if(!d||profileInitialized.current)return;profileInitialized.current=true;const standard=['Truck','Car','Van','Motorcycle'];const type=d.vehicle_type||'';setProfile({name:d.name||user.name,phone:d.phone||'',secondaryPhone:d.secondary_phone||'',vehicleType:type&&!standard.includes(type)?'Other':type,otherVehicleType:type&&!standard.includes(type)?type:'',vehicleModel:d.vehicle_model||'',vehiclePlate:d.vehicle_plate||''})},[data.driver,user.name]);
 const refresh=async()=>{try{setData(await api('/dashboard'));setError('')}catch(e){setError(e.message)}finally{setLoading(false)}};
 useEffect(()=>{refresh()},[]);
 const openProfile=()=>{const d=data.driver;const type=d?.vehicle_type||'';const standard=['Truck','Car','Van','Motorcycle'];setProfile({name:d?.name||user.name,phone:d?.phone||'',secondaryPhone:d?.secondary_phone||'',vehicleType:type&&!standard.includes(type)?'Other':type,otherVehicleType:type&&!standard.includes(type)?type:'',vehicleModel:d?.vehicle_model||'',vehiclePlate:d?.vehicle_plate||''});setProfileError('');setNotice('');setPage('profile')};
 const saveProfile=async e=>{e.preventDefault();setBusy(true);setProfileError('');try{await api('/driver/profile',{method:'PUT',body:JSON.stringify(profilePayload(profile))});await refresh();setNotice('Profile updated successfully.')}catch(e){setProfileError(e.message)}finally{setBusy(false)}};
 const update=async(trip,action)=>{setBusy(true);setNotice('');try{await api('/trips/'+trip.id+'/chat',{method:'POST',body:JSON.stringify({action})});setNotice('Trip updated successfully.');await refresh()}catch(e){setNotice(e.message)}finally{setBusy(false)}};
 const displayName=data.driver?.name||user.name;
 const active=data.trips.filter(t=>activeStatuses.includes(t.status));
 if(profileIncomplete) return <div className="auth-page"><div className="panel auth-form-wrap"><h2>Complete your driver details</h2><p className="auth-intro">Add your selfie, phone number, and vehicle information to continue.</p><form onSubmit={saveProfile}><label>Full name<input required maxLength={100} autoComplete="name" value={profile.name} onChange={e=>setProfile({...profile,name:e.target.value})}/></label><ContactField label="Primary contact number" required value={profile.phone} onChange={value=>setProfile({...profile,phone:value})}/><ContactField label="Second contact number (optional)" value={profile.secondaryPhone} onChange={value=>setProfile({...profile,secondaryPhone:value})}/><VehicleFields form={profile} setForm={setProfile}/><SelfieField form={profile} setForm={setProfile} hasSelfie={!!data.driver?.has_selfie}/>{profileError&&<div className="auth-error" role="alert">{profileError}</div>}<button className="primary full" disabled={busy}>Save details</button></form><button className="logout" onClick={onLogout}>Sign out</button></div></div>;
 return <div className="app"><Sidebar workspace="DRIVER"><nav><button className={page==='monitoring'?'active':''} onClick={()=>{setPage('monitoring');setNotice('')}}><Radio size={18}/> Operations monitoring</button><button className={page==='dashboard'?'active':''} onClick={()=>{setPage('dashboard');setNotice('')}}><LayoutDashboard size={18}/> My dashboard</button><button className={page==='trips'?'active':''} title="My trips" onClick={()=>{setPage('trips');setNotice('');refresh()}}><Route size={18}/> My trips</button><button className={page==='sms'?'active':''} onClick={()=>{setPage('sms');setNotice('');refresh()}}><MessageSquareText size={18}/> SMS simulator</button><button className={page==='profile'?'active':''} onClick={openProfile} disabled={!data.driverLinked}><UserRound size={18}/> My profile</button></nav><div className="sidebar-bottom"><div className="help-icon"><Truck size={18}/></div><strong>Ready for the road.</strong><p>View your assignments and keep dispatch updated.</p></div></Sidebar><main className="main"><header className="topbar"><div className="breadcrumb">Workspace <ChevronRight size={14}/> <strong>{page==='monitoring'?'Operations monitoring':page==='profile'?'My profile':page==='trip-sms'?'Trip chat':page==='sms'?'SMS simulator':page==='trips'?'My trips':'My dashboard'}</strong></div><div className="top-right"><span className="avatar">{displayName.charAt(0).toUpperCase()}</span><div className="profile"><strong>{displayName}</strong><small>Driver</small></div><button className="logout" onClick={onLogout}>Sign out</button></div></header><div className="content">{error&&<div className="alert error">{error} <button onClick={refresh}>Retry</button></div>}{notice&&<div className="alert" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={16}/></button></div>}{data.driverLinked===false&&<div className="alert error">Your account is not linked to a driver record. Ask an administrator to run the driver accounts migration.</div>}{page==='monitoring'?<OperationsMonitoringPage api={api} role="driver" onChanged={refresh} enabled={!!data.driverLinked} onOpen={id=>{setTripSmsId(id);setPage('trip-sms')}}/>:page==='trip-sms'?<TripSmsPage key={tripSmsId} tripId={tripSmsId} role="driver" onChanged={refresh} onBack={()=>{setPage('trips');refresh()}}/>:page==='sms'?<SmsSimulator trips={data.trips} role="driver" loading={loading} onChanged={refresh}/>:page==='trips'?<><div className="page-heading"><div><div className="eyebrow"><span/> DRIVER WORKSPACE</div><h1>My trips</h1><p>Review your assigned trips and update their progress.</p></div><button className="refresh" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div><section className="board driver-trips"><div className="board-heading"><div><h2>My trips <span className="count">{data.trips.length}</span></h2><p>Review your route and send progress updates to dispatch.</p></div></div>{data.trips.length?data.trips.map(t=><article className="driver-trip" key={t.id} role="link" tabIndex={0} aria-label={'Open trip '+t.code} onClick={e=>{if(e.target.closest('button,a'))return;setTripSmsId(t.id);setPage('trip-sms');setNotice('')}} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();setTripSmsId(t.id);setPage('trip-sms');setNotice('')}}}><div className="driver-trip-head"><strong className="trip-code">{t.code}</strong><Badge status={t.status}/></div><h3>{t.pickup} <ArrowRight size={16}/> {t.destination}</h3><div className="driver-map-links"><LocationLink label="Pickup pin" lat={t.pickup_lat} lng={t.pickup_lng}/><LocationLink label="Destination pin" lat={t.destination_lat} lng={t.destination_lng}/></div><p>{t.cargo} ? {t.truck_plate||'No vehicle assigned'} ? Due {date(t.deadline,true)}</p><div className="driver-actions"><button className="secondary" onClick={()=>{setTripSmsId(t.id);setPage('trip-sms');setNotice('')}}><MessageSquareText size={15}/> Open trip chat</button>{tripActions(t.status).map(action=><button className="secondary" key={action} disabled={busy} onClick={()=>update(t,action)}>{tripUpdateLabel(action,t.status)}</button>)}{t.status==='Delivery reported'&&<p>Delivery reported. Awaiting dispatcher verification.</p>}</div></article>):<div className="empty"><div className="empty-icon"><Package size={23}/></div><strong>{loading?'Loading trips...':'No assignments yet'}</strong><p>Your assigned trips will appear here.</p></div>}</section></>:page==='profile'?<><div className="page-heading"><div><div className="eyebrow"><span/> DRIVER WORKSPACE</div><h1>My profile</h1><p>Update your name and vehicle information.</p></div></div><section className="panel driver-profile"><form onSubmit={saveProfile}><label>Full name<input required maxLength={100} autoComplete="name" value={profile.name} onChange={e=>setProfile({...profile,name:e.target.value})}/></label><label>Email address<input type="email" value={user.email} disabled/></label><ContactField label="Primary contact number" required value={profile.phone} onChange={value=>setProfile({...profile,phone:value})}/><ContactField label="Second contact number (optional)" value={profile.secondaryPhone} onChange={value=>setProfile({...profile,secondaryPhone:value})}/><VehicleFields form={profile} setForm={setProfile}/><SelfieField form={profile} setForm={setProfile} hasSelfie={!!data.driver?.has_selfie}/>{profileError&&<div className="form-error" role="alert">{profileError}</div>}<button className="primary" disabled={busy}>{busy?'Saving...':'Save changes'}</button></form></section></>:<><div className="page-heading"><div><div className="eyebrow"><span/> DRIVER WORKSPACE</div><h1>My dashboard</h1><p>Welcome, {displayName}. Your assignments and updates are here.</p></div><button className="refresh" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div>{data.driverLinked&&<DriverLocation tracking={tracking}/>}<div className="stats driver-stats"><div className="stat"><div className="stat-top"><span>Active assignments</span><div className="stat-icon blue"><Route size={18}/></div></div><div className="stat-number">{active.length}</div><p>Trips requiring your attention</p></div><div className="stat"><div className="stat-top"><span>Completed trips</span><div className="stat-icon green"><CircleCheck size={18}/></div></div><div className="stat-number">{data.trips.filter(t=>t.status==='Delivered').length}</div><p>Deliveries completed</p></div></div>{!loading&&<TripCharts trips={data.trips}/>}<button className="secondary" onClick={()=>setPage('trips')}><Route size={15}/> View my trips</button><section className="panel driver-messages"><div className="log-heading"><div><h2>Simulator activity</h2><p>Previous simulated updates and notices.</p></div></div>{data.messages.length?data.messages.slice(0,10).map(m=><div className="message" key={m.id}><div className="message-icon"><MessageSquareText size={16}/></div><div className="message-content"><div className="message-meta"><strong>{m.direction==='Incoming'?'You':'Dispatch'}</strong><time>{date(m.created_at,true)}</time></div><p>{m.body}</p></div></div>):<p>No messages yet.</p>}</section></>}</div></main></div>;
}
function Auth({onAuthenticated}) {
 const [register,setRegister]=useState(false),[form,setForm]=useState({name:'',email:'',password:'',phone:''}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmation,setConfirmation]=useState('');
 const submit=async e=>{e.preventDefault();setError('');if(register&&form.password!==confirmation){setError('Passwords do not match.');return}setBusy(true);try{const result=await api('/auth/'+(register?'register':'login'),{method:'POST',body:JSON.stringify(register?profilePayload(form):form)});onAuthenticated(result.user)}catch(e){setError(e.message)}finally{setBusy(false)}};
 return <div className="auth-page"><div className="auth-shell"><div className="auth-story"><img src={logo} alt="Ehncor"/><div className="story-copy"><div className="story-label"><span/> YOUR DISPATCH WORKSPACE</div><h1>Keep your cargo<br/><em>moving forward.</em></h1><p>From the first pickup to the final delivery, stay connected to every trip.</p></div><div className="story-footer"><span>Built for the road ahead.</span><span>01 / 01</span></div></div><div className="auth-side"><div className="auth-form-wrap"><div className="auth-mobile-logo"><img src={logo} alt="Ehncor"/></div><span className="auth-kicker">WELCOME TO EHNCOR</span><h2>{register?'Create your account':'Welcome back'}</h2><p className="auth-intro">{register?'Create your driver account. Dispatcher accounts are created by an admin.':'Sign in to manage your dispatch workspace.'}</p><form onSubmit={submit}>{register&&<label>Full name<input required maxLength={100} autoComplete="name" placeholder="Your full name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>}{register&&<><ContactField label="Primary contact number" required value={form.phone} onChange={value=>setForm({...form,phone:value})}/><ContactField label="Second contact number (optional)" value={form.secondaryPhone} onChange={value=>setForm({...form,secondaryPhone:value})}/></>}{register&&<><VehicleFields form={form} setForm={setForm}/><SelfieField form={form} setForm={setForm}/></>}<label>Email address<input required type="email" maxLength={190} autoComplete="email" placeholder="you@example.com" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><PasswordField label="Password" autoComplete={register?'new-password':'current-password'} placeholder={register?'At least 8 characters':'Enter your password'} value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/>{register&&<PasswordField label="Re-enter password" placeholder="Re-enter your password" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/>}{error&&<div className="auth-error" role="alert">{error}</div>}<button className="primary full auth-submit" disabled={busy}>{busy?'Please wait...':register?'Create account':'Sign in'} <ArrowRight size={16}/></button></form><p className="auth-switch">{register?'Already have an account?':'New to Ehncor?'} <button onClick={()=>{setRegister(!register);setConfirmation('');setError('')}}>{register?'Sign in':'Create an account'}</button></p></div><div className="auth-bottom">EHNCOR <span>KEEPING CARGO CONNECTED</span></div></div></div></div>
}
function Root(){
 const [user,setUser]=useState(null),[checking,setChecking]=useState(true),[problem,setProblem]=useState('');
 const check=async()=>{setChecking(true);try{const r=await fetch(apiBase+'/api/auth/me',{credentials:'include'});if(r.ok)setUser((await r.json()).user);else if(r.status!==401)throw new Error('Could not connect to the workspace.');setProblem('')}catch(e){setProblem('Could not connect to the workspace. Check that the server is running.')}finally{setChecking(false)}};
 useEffect(()=>{check();const expired=()=>setUser(null);window.addEventListener('session-expired',expired);return()=>window.removeEventListener('session-expired',expired)},[]);
 const logout=async()=>{try{await api('/auth/logout',{method:'POST'})}finally{setUser(null)}};
 if(checking)return <div className="auth-loading">Loading Ehncor...</div>;
 if(problem)return <div className="auth-loading">{problem} <button onClick={check}>Try again</button></div>;
 return user?(user.role==='driver'?<DriverApp user={user} onLogout={logout}/>:user.role==='office_staff'?<OfficeApp api={api} user={user} onLogout={logout} Sidebar={Sidebar}/>:<App user={user} onLogout={logout}/>):<Auth onAuthenticated={setUser}/>;
}
createRoot(document.getElementById('root')).render(<Root/>);
