import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {promisify} from 'node:util';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import {defaultAccounts,ensureDefaultAccounts} from './seed-accounts.js';
dotenv.config();

test('each role has a hashed default login, repeated seeding preserves accounts, cleanup retains history',async()=>{
 const database='kargalink_accounts_test_'+process.pid;
 const options={host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',multipleStatements:true};
 const db=await mysql.createConnection(options);let pool;
 try {
  await db.query((await readFile(new URL('./schema.sql',import.meta.url),'utf8')).replaceAll('kargalink',database));
  const [[empty]]=await db.query('SELECT COUNT(*) count FROM drivers');assert.equal(empty.count,0);
  pool=mysql.createPool({...options,database});
  await ensureDefaultAccounts(pool,{});
  const [before]=await db.query('SELECT * FROM users ORDER BY id');assert.equal(before.length,4);
  for(const account of defaultAccounts) {
   const user=before.find(u=>u.role===account.role);assert.equal(user.email,account.email);
   const [salt,hash]=user.password_hash.split(':');
   assert.equal((await promisify(crypto.scrypt)(account.password,salt,64)).toString('hex'),hash);
  }
  const [[driver]]=await db.query('SELECT d.user_id,u.role FROM drivers d JOIN users u ON u.id=d.user_id');assert.equal(driver.role,'driver');
  await ensureDefaultAccounts(pool,{DRIVER_PASSWORD:'ChangedSeedPassword123!'});
  const [after]=await db.query('SELECT * FROM users ORDER BY id');assert.deepEqual(after,before);
  const [[count]]=await db.query('SELECT COUNT(*) count FROM drivers');assert.equal(count.count,1);
  // A configured email belonging to a different role must never be converted.
  await ensureDefaultAccounts(pool,{DISPATCHER_EMAIL:'driver@kargalink.local'});
  assert.equal((await db.query("SELECT role FROM users WHERE email='driver@kargalink.local'"))[0][0].role,'driver');
  // Add the retired samples with fresh IDs shifted out of the fixture range.
  await db.query('UPDATE drivers SET id=10');
  await db.query(await readFile(new URL('./fixtures/drivers.sql',import.meta.url),'utf8'));
  await db.query("INSERT INTO trips (pickup,destination,cargo,deadline,driver_id) VALUES ('A','B','History','2099-01-01',1)");
  const migration=await readFile(new URL('./accounts-migration.sql',import.meta.url),'utf8');
  await db.query(migration);await db.query(migration);
  const [remaining]=await db.query('SELECT id FROM drivers ORDER BY id');assert.deepEqual(remaining.map(d=>d.id),[1,10]);
 } finally {if(pool)await pool.end();await db.query('DROP DATABASE IF EXISTS `'+database+'`');await db.end();}
});
