import test from 'node:test';
import assert from 'node:assert/strict';
import {billingStatistics,driverStatistics,fleetStatistics,percentage,tripStatistics} from '../client/src/statistics.js';

test('dashboard totals exclude reported and verified deliveries from overdue work',()=>{
 const now=Date.parse('2026-12-12T12:00:00');
 const trips=['Queued','Assigned','Delayed','Delivery reported','Delivered'].map(status=>({status,deadline:'2026-12-11 12:00:00',created_at:'2026-12-01 12:00:00'}));
 trips.push({status:'In transit',deadline:'2026-12-13 12:00:00'});
 const stats=tripStatistics(trips,now);
 assert.equal(stats.overdue,3);
 assert.equal(stats.completed,1);
 assert.equal(stats.completionRate,16.7);
 assert.equal(stats.statuses.reduce((sum,row)=>sum+row.value,0),trips.length);
 assert.equal(percentage(0,0),null);
 assert.equal(tripStatistics([]).completionRate,null);
});

test('monthly chart fills gaps and crosses year boundaries with creation cohorts',()=>{
 const stats=tripStatistics([
  {created_at:'2025-11-01 10:00:00',status:'Delivered'},
  {created_at:'2026-02-01 10:00:00',status:'Delivered'},
  {created_at:'2026-02-15 10:00:00',status:'Queued'}
 ]);
 assert.deepEqual(stats.trend.map(row=>row.key),['2025-09','2025-10','2025-11','2025-12','2026-01','2026-02']);
 assert.equal(stats.trend[3].total,0);
 assert.equal(stats.trend.at(-1).total,2);
 assert.equal(stats.trend.at(-1).completed,1);
 assert.deepEqual(tripStatistics([]).trend,[]);
});

test('driver performance separates namesakes and excludes unmeasurable deliveries',()=>{
 const base={driver_id:1,driver_name:'Alex',status:'Delivered',deadline:'2026-12-12 12:00:00'};
 const rows=driverStatistics([
  {...base,delivered_at:'2026-12-12 12:00:00',delay_count:'2'},
  {...base,delivered_at:'2026-12-12 13:00:00',delay_count:0},
  {...base,delivered_at:null},
  {...base,status:'Delivery reported',delivered_at:'2026-12-12 11:00:00'},
  {...base,driver_id:2,delivered_at:null},
  {...base,driver_id:null}
 ]);
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0],{id:1,name:'Alex',total:4,completed:3,delayed:1,measured:2,onTime:1,onTimeRate:50});
 assert.equal(rows[1].onTimeRate,null);
});

test('fleet categories count each driver and truck once',()=>{
 const profile={vehicle_type:'Truck',vehicle_model:'Isuzu',vehicle_plate:'ABC 123'};
 const drivers=[{...profile},{busy:'1',unavailable:1},{unavailable:1,vehicle_reserved:1},{vehicle_reserved:1},{}];
 const trucks=[{busy:'1',assigned_driver_id:1},{busy:'0',assigned_driver_id:2},{assigned_driver_id:null}];
 assert.deepEqual(fleetStatistics(drivers,trucks),{
  onTrip:1,unavailable:1,reserved:1,profileIncomplete:1,available:1,busyTrucks:1,assignedTrucks:1,unassignedTrucks:1
 });
});

test('billing statistics group payments by invoice month and handle missing amounts',()=>{
 const stats=billingStatistics([
  {invoice_id:null},
  {invoice_id:1,invoice_date:'2025-12-21',invoice_total_cents:'2000',invoice_paid_cents:'500'},
  {invoice_id:2,invoice_date:'2026-02-02',invoice_total_cents:'3000',invoice_paid_cents:'3000'},
  {invoice_id:3,invoice_date:'2026-02-02',invoice_total_cents:4000,invoice_paid_cents:0},
  {invoice_id:4,invoice_date:'2026-02-02',invoice_total_cents:null,invoice_paid_cents:null}
 ]);
 const {trend,...summary}=stats;
 assert.deepEqual(summary,{ready:1,invoiced:4,billed:9000,paid:3500,balance:5500,settled:1,partial:1,unpaid:1,unknown:1});
 assert.deepEqual(trend.slice(-3).map(({key,billed,paid})=>[key,billed,paid]),[['2025-12',2000,500],['2026-01',0,0],['2026-02',7000,3000]]);
 assert.deepEqual(billingStatistics([]).trend,[]);
});
