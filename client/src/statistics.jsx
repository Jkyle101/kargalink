import React from 'react';
import {tripStatistics,driverStatistics,percentage} from './statistics.js';
import './statistics.css';

const rate=value=>value===null?'—':value+'%';
function Metric({label,value,detail}){return <article className="insight-metric"><span>{label}</span><strong>{value}</strong><p>{detail}</p></article>}
export function TripCharts({trips}){
 const {statuses,trend}=tripStatistics(trips);
 const max=Math.max(1,...trend.map(m=>m.total));
 return <div className="insight-charts"><section className="panel insight-panel"><h2>Trips by status</h2><p>Current status of {trips.length} trips</p>{trips.length?<div className="insight-statuses">{statuses.map(({label,value})=><div className="insight-status" key={label}><span>{label}</span><div className="insight-track"><i className={'insight-fill '+label.toLowerCase().replaceAll(' ','-')} style={{width:(value/trips.length*100)+'%'}}/></div><strong>{value}</strong><small>{rate(percentage(value,trips.length))}</small></div>)}</div>:<p className="insight-empty">No trips to chart yet.</p>}</section><section className="panel insight-panel"><h2>Monthly trip volume</h2><p>Latest six months through the newest trip creation month</p><div className="insight-legend"><span><i/>Created</span><span><i className="completed"/>Currently delivered</span></div>{trend.length?<div className="insight-months">{trend.map(m=><div className="insight-month" key={m.key}><div className="insight-bars" role="img" aria-label={`${m.label}: ${m.total} created, ${m.completed} currently delivered`}><div><strong>{m.total}</strong><i style={{height:(m.total/max*115)+'px'}}/></div><div><strong>{m.completed}</strong><i className="completed" style={{height:(m.completed/max*115)+'px'}}/></div></div><span>{m.label}</span></div>)}</div>:<p className="insight-empty">Monthly statistics appear when trips are created.</p>}<p className="insight-footnote">Delivered counts are grouped by trip creation month.</p></section></div>;
}
export function DashboardStatistics({data,admin=false}){
 const stats=tripStatistics(data.trips);
 const drivers=data.drivers||[],trucks=data.trucks||[];
 return <div className="dashboard-insights"><div className="insight-metrics"><Metric label="Completion rate" value={rate(stats.completionRate)} detail={`${stats.completed} verified deliveries out of ${data.trips.length} trips`}/><Metric label="Past deadline" value={stats.overdue} detail="Queued or active trips past their deadline"/><Metric label="Awaiting verification" value={data.trips.filter(t=>t.status==='Delivery reported').length} detail="Delivery reports ready for review"/>{admin&&<><Metric label="Available drivers" value={`${drivers.filter(d=>!Number(d.busy)&&!Number(d.unavailable)&&!Number(d.vehicle_reserved)).length} / ${drivers.length}`} detail="Not busy, unavailable, or vehicle-reserved"/><Metric label="Truck utilization" value={rate(percentage(trucks.filter(t=>Number(t.busy)).length,trucks.length))} detail={`${trucks.filter(t=>Number(t.busy)).length} of ${trucks.length} trucks on active trips`}/></>}</div><TripCharts trips={data.trips}/></div>;
}
export function DriverPerformance({trips}){
 const rows=driverStatistics(trips);
 return <section className="board insight-performance"><div className="board-heading"><div><h2>Driver performance</h2><p>Assigned trips in this reporting period. On-time rates use measured, verified deliveries.</p></div></div><div className="table-wrap"><table><thead><tr>{['Driver','Assigned trips','Completed','Trips with delays','On-time rate'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.total}</td><td>{row.completed}</td><td>{row.delayed}</td><td>{rate(row.onTimeRate)} <small>{row.measured} measured</small></td></tr>)}{!rows.length&&<tr><td colSpan={5} className="insight-empty">No assigned trips in this reporting period.</td></tr>}</tbody></table></div></section>;
}
