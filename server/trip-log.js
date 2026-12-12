export function validLocalMinute(value) {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)||value.slice(0,4)<'1000') return false;
 const date=new Date(value+'Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,16)===value;
}

export function tripLogValues(body) {
 const fields=[['bookingNumber','Booking number',60],['tripTicket','Trip ticket',60],['customerName','Customer name',200],['callerName','Caller name',200]];
 const values=fields.map(([key,label,limit])=>{
  const value=body[key];
  if(value===undefined) return null;
  if(typeof value!=='string'||value.trim().length>limit||(key!=='tripTicket'&&!value.trim())) {
   throw Object.assign(new Error('Enter a valid '+label.toLowerCase()+'.'),{status:400});
  }
  return value.trim();
 });
 if(body.scheduledAt!==undefined&&!validLocalMinute(body.scheduledAt)) throw Object.assign(new Error('Enter a valid scheduled trip date and time.'),{status:400});
 return [...values,body.scheduledAt?.replace('T',' ')??null];
}
