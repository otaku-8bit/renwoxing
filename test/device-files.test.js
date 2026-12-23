import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDeviceWrites} from '../lib/runtime/device-files.js';

test('保存附件先于数据库，移除旧文件在数据库之后，未改动的照片不重复写', async()=>{
  const calls=[];
  const store=createDeviceWrites({
    write:async(k,v)=>calls.push([k,v]), remove:async k=>calls.push(['delete',k]),
  });
  store.set('db',()=>1,true);
  store.set('old',null);
  store.set('new',()=>2);
  store.set('new',()=>3);
  await store.flush();
  await store.flush();
  assert.deepEqual(calls,[['new',3],['db',1],['delete','old']]);
});

test('连续保存的快照不交错，后到的写入不会被较早完成的操作覆盖', async()=>{
  const work=[],started=Promise.withResolvers(),allow=Promise.withResolvers();
  let state=1;
  const store=createDeviceWrites({
    write:async(key,n)=>{
      if(key==='photo1'){started.resolve();await allow.promise;}
      work.push([key,n]);
    },
  });
  store.set('photo1',()=>1);
  store.set('db',()=>state,true);
  const first=store.flush();
  await started.promise;
  state++;
  store.set('photo2',()=>2);
  store.set('db',()=>state,true);
  const last=store.flush();
  assert.equal(first,last);
  allow.resolve();
  await Promise.all([first,last]);
  assert.deepEqual(work,[['photo1',1],['db',1],['photo2',2],['db',2]]);
});

test('存储不足时不先写引用、不误删原图；重试不重复写成功的文件',async()=>{
  const saved=[];
  let failed='photo';
  const store=createDeviceWrites({
    write:async k=>{if(failed===k)throw new Error('full');saved.push(k);},
    remove:async k=>saved.push('delete '+k),
  });
  store.set('db',()=>1,true);
  store.set('photo',()=>1);
  store.set('old',null);
  await assert.rejects(store.flush(),/full/);
  assert.deepEqual(saved,[]);
  failed='db';
  await assert.rejects(store.flush(),/full/);
  assert.deepEqual(saved,['photo']);
  failed=null;
  await store.flush();
  assert.deepEqual(saved,['photo','db','delete old']);
});

test('快照生成失败后保留队列，下一次保存能恢复',async()=>{
  const saved=[];
  const store=createDeviceWrites({write:async(key,n)=>saved.push(n)});
  store.set('db',()=>{throw new Error('snapshot');},true);
  await assert.rejects(store.flush(),/snapshot/);
  store.set('db',()=>2,true);
  await store.flush();
  assert.deepEqual(saved,[2]);
});

