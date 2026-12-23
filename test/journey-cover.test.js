import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Run the actual image measurement and cover selection with controlled images.
function coverFixture(media, dimensions){
 const source=fs.readFileSync(new URL('../public/journey-mode.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf(' const CARD_RATIO='),source.indexOf(' function toast(',source.indexOf(' const CARD_RATIO=')));
 assert.ok(code.includes('async function queuePhoto'));
 const area={innerHTML:'',isConnected:true};
 let loadCount=0;
 const context=vm.createContext({
  root:{querySelector:()=>area},entries:{a:{media}},stamp:0,getRun:()=>null,
  esc:x=>x,shortName:x=>x,encodeURIComponent,Promise,
  Image:class{set src(url){loadCount++;const size=dimensions[url];queueMicrotask(()=>{if(size){[this.naturalWidth,this.naturalHeight]=size;this.onload();}else this.onerror();});}},
 });
 vm.runInContext(code+'\nthis.queuePhoto=queuePhoto;this.measureImage=measureImage;',context);
 return {area,queue:()=>context.queuePhoto({place:{id:'a',name:'湖'}}),measure:url=>context.measureImage(url),loads:()=>loadCount};
}

test('cover uses the first decodable landscape photo within the original aspect-ratio limits',async()=>{
 const h=coverFixture(['portrait','wide','missing','good','later'].map(id=>({id,kind:'image'})),{
  '/api/media/portrait':[600,900],'/api/media/wide':[2500,1000],
  '/api/media/good':[1600,900],'/api/media/later':[1400,900],
 });
 await h.queue();
 assert.match(h.area.innerHTML,/src="\/api\/media\/good"/);
});

test('cover retains the placeholder when no photo meets the original ratio',async()=>{
 const h=coverFixture([{id:'portrait',kind:'image'}],{'/api/media/portrait':[600,900]});
 await h.queue();
 assert.equal(h.area.innerHTML,'');
});

test('a temporary image failure does not poison the next visit',async()=>{
 const dimensions={},h=coverFixture([{id:'good',kind:'image'}],dimensions);
 await h.queue();assert.equal(h.area.innerHTML,'');
 dimensions['/api/media/good']=[1600,900];await h.queue();
 assert.match(h.area.innerHTML,/src="\/api\/media\/good"/);
});

test('concurrent measurements share a request; failure allows a fresh retry',async()=>{
 const url='/api/media/good',dimensions={},h=coverFixture([],dimensions);
 const first=h.measure(url),second=h.measure(url);assert.equal(first,second);assert.equal(h.loads(),1);
 assert.equal(await first,null);assert.equal(await second,null);
 dimensions[url]=[1600,900];const retry=h.measure(url),alsoRetry=h.measure(url);
 assert.equal(retry,alsoRetry);assert.equal(h.loads(),2);assert.deepEqual(Array.from(await retry),[1600,900]);
 assert.deepEqual(Array.from(await h.measure(url)),[1600,900]);assert.equal(h.loads(),2);
});
