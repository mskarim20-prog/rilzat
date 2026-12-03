'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8'), sw=fs.readFileSync(path.join(__dirname,'../public/sw.js'),'utf8');
const block=app.slice(app.indexOf('let ytP ='),app.indexOf('function placeWrap('));
function harness(){
  const window={}, scripts=[], wraps=[], instances=[], timers=new Map();let tid=0;const S={players:[]};
  const document={createElement(tag){const el={tag,removed:false,remove(){this.removed=true}}; (tag==='script'?scripts:wraps).push(el);return el},head:{appendChild(){}}};
  const navigator={connection:{}}, $=()=>({appendChild(){}});
  const setTimeout=(cb,ms)=>{timers.set(++tid,{cb,ms});return tid},clearTimeout=id=>timers.delete(id);
  const api=new Function('window','document','navigator','S','$','setTimeout','clearTimeout','location','onState','applyCaptions','toast','goTo','preloadNext',block+'\nreturn {ytApi,getPlayers};')(window,document,navigator,S,$,setTimeout,clearTimeout,{origin:'https://example.test'},()=>{},()=>{},()=>{},()=>{},()=>{});
  const player=function(id,opts){this.id=id;this.opts=opts;this.destroy=()=>{};instances.push(this)};
  return {api,window,scripts,wraps,instances,timers,S,navigator,player};
}
const drain=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
test('failed API is retryable and first player does not wait for spare',async()=>{
  const h=harness();const p=h.api.ytApi();h.scripts[0].onerror();await assert.rejects(p);assert.ok(h.scripts[0].removed);
  const next=h.api.ytApi();assert.equal(h.scripts.length,2);h.window.YT={Player:h.player};h.window.onYouTubeIframeAPIReady();await next;
  const load=h.api.getPlayers();await drain();assert.equal(h.instances.length,1);
  h.instances[0].opts.events.onReady();await drain();assert.equal((await load).length,1);
  assert.equal(h.instances.length,2);h.instances[1].opts.events.onReady();await drain();assert.equal(h.S.players.length,2);
});
test('save-data uses one player, timeout cleans up and releases initialization lock',async()=>{
  const low=harness();low.navigator.connection.saveData=true;low.window.YT={Player:low.player};const p=low.api.getPlayers();await drain();low.instances[0].opts.events.onReady();await p;await drain();assert.equal(low.instances.length,1);
  const h=harness();h.window.YT={Player:h.player};const pending=h.api.getPlayers();await drain();[...h.timers.values()][0].cb();await assert.rejects(pending);assert.ok(h.wraps[0].removed);assert.equal(h.S._mk,null);
});
test('private GET never enters CacheStorage; offline returns 503',async()=>{
  const handlers={};let stored=0,options,offline=false,pending;
  const self={addEventListener(k,cb){handlers[k]=cb},skipWaiting(){},clients:{claim(){}}};
  const caches={open(){stored++;throw Error('cache access')},match(){stored++;throw Error('cache match')}};
  const fetch=(req,opt)=>{options=opt;return offline?Promise.reject(Error('offline')):Promise.resolve({ok:true})};
  new Function('self','caches','fetch','location','URL','Response',sw)(self,caches,fetch,{origin:'https://example.test'},URL,Response);
  const request=()=>handlers.fetch({request:{url:'https://example.test/api/saved',method:'GET'},respondWith(p){pending=p}});
  request();await pending;assert.equal(options.cache,'no-store');assert.equal(stored,0);
  offline=true;request();assert.equal((await pending).status,503);assert.equal(stored,0);
});
