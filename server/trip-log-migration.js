const columnsByTable={
 trips:{
  booking_number:'VARCHAR(60) NULL',
  trip_ticket:'VARCHAR(60) NULL',
  customer_name:'VARCHAR(200) NULL',
  caller_name:'VARCHAR(200) NULL',
  scheduled_at:'DATETIME NULL',
  is_sample:'BOOLEAN NOT NULL DEFAULT FALSE'
 },
 trucks:{vehicle_size:'VARCHAR(60) NULL',vehicle_type:'VARCHAR(50) NULL'}
};

export async function migrateTripLog(db) {
 for(const [table,definitions] of Object.entries(columnsByTable)) {
  const [columns]=await db.query('SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',[table]);
  const existing=new Set(columns.map(column=>column.COLUMN_NAME));
  const additions=Object.entries(definitions).filter(([column])=>!existing.has(column));
  if(additions.length) await db.query('ALTER TABLE '+table+' '+additions.map(([column,type])=>'ADD COLUMN '+column+' '+type).join(', '));
 }
}
