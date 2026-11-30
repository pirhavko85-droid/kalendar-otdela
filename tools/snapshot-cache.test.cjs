const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('timestamped shared snapshots bypass CacheStorage and use a network read',async()=>{
 const handlers={},calls=[];let cacheReads=0;const context={self:{location:{origin:'https://calendar.test'},addEventListener:(type,fn)=>handlers[type]=fn},URL,fetch:async(req,options)=>{calls.push({url:req.url,options});return{ok:true}},caches:{match(){cacheReads++;throw Error('Stale cached snapshot')}}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('sw.js','utf8'),context);
 for(const suffix of ['?ts=1','?ts=2']){let response;handlers.fetch({request:{url:'https://calendar.test/data.enc.json'+suffix,method:'GET',mode:'cors'},respondWith:value=>response=value});assert.equal((await response).ok,true)}
 assert.equal(cacheReads,0);assert.equal(calls.length,2);assert.ok(calls.every(c=>c.options.cache==='no-store'));
});
