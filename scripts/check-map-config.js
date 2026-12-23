import fs from 'node:fs';
import {createAgentConfig} from '../lib/agent/config.js';
import {fileURLToPath} from 'node:url';

// Read the same file as server.js, never print credentials or their lengths.
const envPath=fileURLToPath(new URL('../.env',import.meta.url));
if(fs.existsSync(envPath))process.loadEnvFile(envPath);
const dataDir=process.env.DATE_AGENT_DATA_DIR||fileURLToPath(new URL('../../data',import.meta.url));
createAgentConfig(dataDir);
const keys=['AMAP_WEB_KEY','AMAP_JS_KEY','AMAP_JS_SECURITY_CODE'];
const configured=Object.fromEntries(keys.map(key=>[key,Boolean(process.env[key]?.trim())]));
const missing=keys.filter(key=>!configured[key]);
console.log(JSON.stringify({configured,ready:missing.length===0,missing,networkRequests:0},null,2));
if(missing.length)process.exitCode=2;
