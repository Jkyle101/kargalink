import crypto from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(crypto.scrypt);

export const defaultAccounts=[
 {role:'admin',name:'Administrator',prefix:'ADMIN',email:'admin@kargalink.local',password:'KargaLinkAdmin123!'},
 {role:'dispatcher',name:'Default Dispatcher',prefix:'DISPATCHER',email:'dispatcher@kargalink.local',password:'KargaLinkDispatcher123!'},
 {role:'driver',name:'Default Driver',prefix:'DRIVER',email:'driver@kargalink.local',password:'KargaLinkDriver123!'},
 {role:'office_staff',name:'Default Office Staff',prefix:'OFFICE_STAFF',email:'office@kargalink.local',password:'KargaLinkOffice123!'}
];

export async function ensureDefaultAccounts(pool,env=process.env) {
 for(const account of defaultAccounts) {
  const email=(env[account.prefix+'_EMAIL']||account.email).trim().toLowerCase();
  const password=env[account.prefix+'_PASSWORD']||account.password;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>190||password.length<8||password.length>128) throw Error('Invalid '+account.prefix+'_EMAIL or '+account.prefix+'_PASSWORD configuration.');
  const c=await pool.getConnection();
  try {
   await c.beginTransaction();
   const [[existing]]=await c.query('SELECT id,role FROM users WHERE email=?',[email]);
   let user=existing;
   if(!user) {
    const salt=crypto.randomBytes(16).toString('hex');
    const hash=(await scrypt(password,salt,64)).toString('hex');
    // Concurrent startup must preserve whichever account was created first.
    await c.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE id=id',[account.name,email,salt+':'+hash,account.role]);
    [[user]]=await c.query('SELECT id,role FROM users WHERE email=? FOR UPDATE',[email]);
   }
   if(user.role!==account.role) console.warn('Default '+account.role+' email belongs to another role; the account was not changed.');
   else if(account.role==='driver') await c.query("INSERT INTO drivers (name,phone,user_id) SELECT u.name,'',u.id FROM users u WHERE u.id=? AND NOT EXISTS (SELECT 1 FROM drivers d WHERE d.user_id=u.id) ON DUPLICATE KEY UPDATE id=drivers.id",[user.id]);
   await c.commit();
  } catch(e) {await c.rollback();throw e;} finally {c.release();}
 }
}
