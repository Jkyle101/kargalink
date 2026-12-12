import React,{useState} from 'react';
import {billingStatistics,driverStatistics,fleetStatistics,percentage,tripStatistics} from './statistics.js';
import './statistics.css';

const rate=value=>value===null?'—':value+'%';
const currency=new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
const money=cents=>currency.format(cents/100);
function Metric({label,value,detail}) {
 return <article className="insight-metric"><span>{label}</span><strong>{value}</strong><p>{detail}</p></article>;
}
function Breakdown({title,description,rows,empty}){
 const total=rows.reduce((sum,row)=>sum+row.value,0);
 return <section className="panel insight-panel">
  <h2>{title}</h2><p>{description}</p>
  {total?<ul className="insight-statuses">{rows.map(({label,value,tone})=><li className="insight-status" key={label}>
   <span>{label}</span><div className="insight-track" aria-hidden="true"><i className={'insight-fill '+(tone||'')} style={{width:(value/total*100)+'%'}}/></div>
   <strong>{value}</strong><small>{rate(percentage(value,total))}</small>
  </li>)}</ul>:<p className="insight-empty">{empty}</p>}
 </section>;
}
function MonthlyBars({title,description,months,series,empty,format=String}){
 const [selected,setSelected]=useState(null);
 const current=months.find(month=>month.key===selected)||months.at(-1);
 const max=Math.max(1,...months.flatMap(month=>series.map(entry=>month[entry.key])));
 return <section className="panel insight-panel">
  <h2>{title}</h2><p>{description}</p>
  {current?<><div className="insight-legend">{series.map(entry=><span key={entry.key}><i className={entry.tone}/>{entry.label}</span>)}</div>
   <div className="insight-months" role="group" aria-label={title+' by month'}>
    {months.map(month=><button type="button" className="insight-month" key={month.key} aria-pressed={current.key===month.key} aria-label={month.label+', '+series.map(entry=>entry.label+' '+format(month[entry.key])).join(', ')} onClick={()=>setSelected(month.key)}>
     <span className="insight-bars" aria-hidden="true">{series.map(entry=><i key={entry.key} className={entry.tone} style={{height:(month[entry.key]/max*100)+'%'}}/>)}</span>
     <span className="insight-month-label">{month.label}</span>
    </button>)}
   </div>
   <p className="insight-month-detail" aria-live="polite"><strong>{current.label}</strong>{series.map(entry=><span key={entry.key}>{entry.label} <b>{format(current[entry.key])}</b></span>)}</p>
  </>:<p className="insight-empty">{empty}</p>}
 </section>;
}
export function TripCharts({trips}){
 const {statuses,trend}=tripStatistics(trips);
 return <div className="insight-charts">
  <Breakdown title="Trips by status" description={'Current status of '+trips.length+' trips'} rows={statuses.map(row=>({...row,tone:row.label.toLowerCase().replaceAll(' ','-')}))} empty="No trips to chart yet."/>
  <MonthlyBars title="Monthly trip volume" description="Trips created and currently delivered, grouped by creation month." months={trend} series={[{key:'total',label:'Created'},{key:'completed',label:'Delivered',tone:'completed'}]} empty="Monthly statistics appear when trips are created."/>
 </div>;
}
export function DashboardStatistics({data,admin=false}){
 const stats=tripStatistics(data.trips);
 const drivers=data.drivers||[],trucks=data.trucks||[];
 const fleet=admin?fleetStatistics(drivers,trucks):null;
 return <div className="dashboard-insights">
  <div className="insight-metrics">
   <Metric label="Completion rate" value={rate(stats.completionRate)} detail={`${stats.completed} verified deliveries out of ${data.trips.length} trips`}/>
   <Metric label="Past deadline" value={stats.overdue} detail="Queued or active trips past their deadline"/>
   <Metric label="Awaiting verification" value={data.trips.filter(t=>t.status==='Delivery reported').length} detail="Delivery reports ready for review"/>
   {fleet&&<><Metric label="Available drivers" value={`${fleet.available} / ${drivers.length}`} detail="Drivers ready for assignment"/>
   <Metric label="Truck utilization" value={rate(percentage(fleet.busyTrucks,trucks.length))} detail={`${fleet.busyTrucks} of ${trucks.length} trucks on active trips`}/></>}
  </div>
  <TripCharts trips={data.trips}/>
  {fleet&&<div className="insight-charts">
   <Breakdown title="Driver readiness" description={drivers.length+' drivers in the workspace'} rows={[{label:'Available',value:fleet.available,tone:'completed'},{label:'On trip',value:fleet.onTrip,tone:'delivery-reported'},{label:'Unavailable',value:fleet.unavailable,tone:'delayed'},{label:'Vehicle reserved',value:fleet.reserved},{label:'Incomplete profile',value:fleet.profileIncomplete}]} empty="Driver statistics appear when drivers are added."/>
   <Breakdown title="Fleet utilization" description={trucks.length+' vehicles in the fleet'} rows={[{label:'On active trips',value:fleet.busyTrucks,tone:'delivery-reported'},{label:'Assigned and idle',value:fleet.assignedTrucks,tone:'completed'},{label:'Unassigned',value:fleet.unassignedTrucks}]} empty="Fleet statistics appear when vehicles are added."/>
  </div>}
 </div>;
}
export function BillingStatistics({trips}){
 const stats=billingStatistics(trips);
 const payments=[{label:'Paid',value:stats.settled,tone:'completed'},{label:'Partially paid',value:stats.partial,tone:'delivery-reported'},{label:'Unpaid',value:stats.unpaid,tone:'delayed'},{label:'Amounts missing',value:stats.unknown}].filter(row=>row.label!=='Amounts missing'||row.value>0);
 return <section className="dashboard-insights" aria-label="Billing overview">
  <div className="insight-metrics">
   <Metric label="Ready for billing" value={stats.ready} detail="Verified trips awaiting an invoice"/>
   <Metric label="Invoices prepared" value={stats.invoiced} detail="Saved invoices"/>
   <Metric label="Total billed" value={money(stats.billed)} detail="Across invoices with recorded amounts"/>
   <Metric label="Outstanding balance" value={money(stats.balance)} detail={money(stats.paid)+' in recorded payments'}/>
  </div>
  <div className="insight-charts">
   <MonthlyBars title="Monthly billing" description="Billed amounts and recorded payments, grouped by invoice date." months={stats.trend} series={[{key:'billed',label:'Billed'},{key:'paid',label:'Recorded paid',tone:'completed'}]} empty="Monthly statistics appear when invoices are saved." format={money}/>
   <Breakdown title="Invoice payment status" description={stats.invoiced+' prepared invoices'} rows={payments} empty="Save an invoice to track its payment status."/>
  </div>
 </section>;
}
export function DriverPerformance({trips}){
 const rows=driverStatistics(trips);
 return <section className="board insight-performance"><div className="board-heading"><div><h2>Driver performance</h2><p>Assigned trips in this reporting period. On-time rates use measured, verified deliveries.</p></div></div><div className="table-wrap"><table><thead><tr>{['Driver','Assigned trips','Completed','Trips with delays','On-time rate'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.total}</td><td>{row.completed}</td><td>{row.delayed}</td><td>{rate(row.onTimeRate)} <small>{row.measured} measured</small></td></tr>)}{!rows.length&&<tr><td colSpan={5} className="insight-empty">No assigned trips in this reporting period.</td></tr>}</tbody></table></div></section>;
}
