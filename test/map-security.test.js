import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {localRequestAllowed,mapProxyTarget,redactMapSecrets} from '../lib/local-security.js';

test('local app rejects hostile Host, cross-origin and cross-site requests',()=>{
 const req=headers=>({headers});
 assert.equal(localRequestAllowed(req({host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','sec-fetch-site':'same-origin'})),true);
 assert.equal(localRequestAllowed(req({host:'localhost:4173'})),true);
 for(const headers of [{host:'attacker.test:4173'},{host:'127.0.0.1:4173',origin:'https://attacker.test'},{host:'127.0.0.1:4173','sec-fetch-site':'cross-site'},{host:'localhost:4173',origin:'http://localhost:9999'},{host:'localhost.attacker.test'},{}])assert.equal(localRequestAllowed(req(headers)),false);
});
test('map proxy pins upstream and credentials; private credentials redact, public JS key stays',()=>{
 const env={AMAP_WEB_KEY:'fixture-web-secret',AMAP_JS_KEY:'fixture-public-js',AMAP_JS_SECURITY_CODE:'fixture-security-code'};
 const target=mapProxyTarget(new URL('http://localhost/_AMapService/v4/map/styles?key=hostile&jscode=hostile&key=duplicate'),env);
 assert.equal(target.origin,'https://webapi.amap.com');assert.deepEqual(target.searchParams.getAll('key'),['fixture-public-js']);assert.equal(target.searchParams.get('jscode'),env.AMAP_JS_SECURITY_CODE);
 assert.equal(mapProxyTarget(new URL('http://localhost/_AMapService/v3/place/text'),env).origin,'https://restapi.amap.com');
 assert.throws(()=>mapProxyTarget(new URL('http://localhost/_AMapService/https://attacker.test'),env));
 assert.throws(()=>mapProxyTarget(new URL('http://localhost/_AMapService/v3/place/text?callback=alert(1)'),env));
 assert.equal(redactMapSecrets(Object.values(env).join(' '),env),'[redacted] fixture-public-js [redacted]');
});
test('HTTP protections, secret isolation, proxy JSON integrity and shared quota',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-security-'));
 process.env.DATE_AGENT_DATA_DIR=dir;process.env.AMAP_WEB_KEY='fixture-web-secret';process.env.AMAP_JS_KEY='fixture-public-js';process.env.AMAP_JS_SECURITY_CODE='fixture-security-code';process.env.MAX_MAP_CALLS_PER_DAY='1';
 const {createServer}=await import('../server.js');const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const port=server.address().port;
 const request=(url,headers={})=>new Promise((resolve,reject)=>{const req=http.get({hostname:'127.0.0.1',port,path:url,headers},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,body,headers:res.headers}));});req.on('error',reject);});
 const originalFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(new URL(url).hostname,'restapi.amap.com');assert.equal(options.redirect,'error');return new Response(JSON.stringify({status:'1',test:'fixture-security-code fixture-web-secret'}),{headers:{'content-type':'application/json'}});};
 t.after(async()=>{globalThis.fetch=originalFetch;await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});});
 for(const endpoint of ['/api/map-config','/api/agent/settings','/_AMapService/v3/place/text','/api/search?q=test']){
  assert.equal((await request(endpoint,{Origin:'https://attacker.test'})).status,403);
  assert.equal((await request(endpoint,{Host:'attacker.test'})).status,403);
  assert.equal((await request(endpoint,{'Sec-Fetch-Site':'cross-site'})).status,403);
 }
 assert.equal(calls,0);
 const config=await request('/api/map-config');assert.equal(JSON.parse(config.body).key,'fixture-public-js');assert.ok(!config.body.includes('fixture-security-code'));
 const settings=await request('/api/agent/settings');assert.ok(!settings.body.includes('fixture-'));
 for(const url of ['/agent-settings.json','/.env','/../work/date-agent-data/agent-settings.json'])assert.equal((await request(url)).status,404);
 const proxied=await request('/_AMapService/v3/place/text');assert.deepEqual(JSON.parse(proxied.body),{status:'1',test:'[redacted] [redacted]'});
 assert.equal((await request('/_AMapService/v3/place/text')).status,429);assert.equal(calls,1);
 assert.equal((await request('/api/search?q=test')).status,429);assert.equal(calls,1);
 assert.equal(fs.statSync(dir).mode&0o777,0o700);
});
