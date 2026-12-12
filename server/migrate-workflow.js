import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import {mkdir,readFile,stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {migrateTripLog} from './trip-log-migration.js';
dotenv.config();

// Take a full database backup before the additive, repeatable migration.
const migrationName=process.argv[2]||'workflow';
if(!['workflow','safety','fleet','accounts','trip-log'].includes(migrationName)) throw Error('Choose workflow, safety, fleet, accounts, or trip-log migration.');
const database=process.env.DB_NAME||'kargalink';
if(!/^\w+$/.test(database)) throw Error('Database name must contain only letters, numbers, and underscores.');
const directory=path.join(os.homedir(),'.kargalink-backups');
await mkdir(directory,{recursive:true});
const backup=path.join(directory,database+'-'+migrationName+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sql');
const executable=process.env.MYSQLDUMP_PATH||(process.platform==='win32'?'C:/xampp/mysql/bin/mysqldump.exe':'mysqldump');
await new Promise((resolve,reject)=>{
 const child=spawn(executable,['--host='+ (process.env.DB_HOST||'localhost'),'--port='+(process.env.DB_PORT||'3306'),'--user='+(process.env.DB_USER||'root'),'--single-transaction','--skip-lock-tables','--result-file='+backup,database],{env:{...process.env,MYSQL_PWD:process.env.DB_PASSWORD||''},windowsHide:true,stdio:['ignore','ignore','pipe']});
 let error='';child.stderr.on('data',chunk=>{error+=chunk});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('Backup failed: '+error)));
});
if((await stat(backup)).size===0) throw Error('Backup is empty. Migration was not applied.');
console.log('Database backup: '+backup);
const db=await mysql.createConnection({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',database,multipleStatements:true});
try {
 if(migrationName==='trip-log') await migrateTripLog(db);
 else await db.query(await readFile(new URL('./'+migrationName+'-migration.sql',import.meta.url),'utf8'));
 console.log(migrationName+' migration applied. Existing trips and invoices preserved.');
} finally {await db.end()}
