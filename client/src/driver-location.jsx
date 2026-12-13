import React,{useEffect,useRef,useState} from 'react';
import {ArrowUpRight,MapPin} from 'lucide-react';

const updateInterval=15000;

export function useDriverLocation(enabled,api) {
 const [status,setStatus]=useState('Waiting for your device location…');
 const [lastUpdate,setLastUpdate]=useState(null);
 const retry=useRef(null);
 const geolocation=window.isSecureContext?navigator.geolocation:null;

 useEffect(()=>{
  if(!enabled) return;
  if(!geolocation) {
   setStatus(window.isSecureContext?'Location tracking is unavailable in this browser.':'Location tracking requires HTTPS or localhost.');
   return;
  }

  let stopped=false,pending=false,permissionDenied=false,upload;
  const update=async (retryPermission=false)=>{
   if(pending||document.visibilityState!=='visible'||(permissionDenied&&!retryPermission)) return;
   pending=true;
   try {
    const {coords}=await new Promise((resolve,reject)=>{
     geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:10000,maximumAge:0});
    });
    if(stopped) return;
    permissionDenied=false;
    upload=new AbortController();
    const timeout=setTimeout(()=>upload.abort(),10000);
    try {
     await api('/driver/location',{method:'PUT',body:JSON.stringify({lat:coords.latitude,lng:coords.longitude}),signal:upload.signal});
    } finally {
     clearTimeout(timeout);
     upload=null;
    }
    if(stopped) return;
    setLastUpdate(new Date());
    setStatus('Location sharing is active.');
   } catch(error) {
    if(stopped) return;
    permissionDenied=error.code===1;
    if(permissionDenied) setStatus('Allow location access in your browser, then retry.');
    else if(error.code===2||error.code===3) setStatus('Waiting for a location fix. Check your device location settings.');
    else setStatus('Location update could not reach dispatch. Retrying automatically.');
   } finally {
    pending=false;
   }
  };

  const resume=()=>update(true);
  retry.current=resume;
  update();
  const timer=setInterval(update,updateInterval);
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',resume);
  return ()=>{
   stopped=true;
   upload?.abort();
   clearInterval(timer);
   retry.current=null;
   document.removeEventListener('visibilitychange',resume);
   window.removeEventListener('online',resume);
  };
 },[enabled,api,geolocation]);

 return {status,lastUpdate,retry:geolocation?()=>retry.current?.():null};
}

export function DriverLocation({tracking}) {
 const {status,lastUpdate,retry}=tracking;
 return <section className="panel driver-location">
  <div>
   <h2>Location tracking</h2>
   <p>Keep this tab visible to share your location automatically with dispatch.</p>
   <p role="status">{status}</p>
   {lastUpdate&&<p>Last sent {lastUpdate.toLocaleTimeString('en-PH')}</p>}
  </div>
  {retry&&<button className="secondary" onClick={retry}><MapPin size={15}/> Update location now</button>}
 </section>;
}

export function LocationLink({lat,lng,label='View map pin'}) {
 if(lat==null||lng==null) return null;
 return <a className="location-link" href={'https://www.google.com/maps/search/?api=1&query='+lat+','+lng} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={13}/></a>;
}
