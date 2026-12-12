import test from 'node:test';
import assert from 'node:assert/strict';
import {tripStatistics,driverStatistics,percentage} from '../client/src/statistics.js';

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
