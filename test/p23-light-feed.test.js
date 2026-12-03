'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
test('only neighboring slides hydrate thumbnails and backgrounds, even after long jumps', () => {
  const slides = Array.from({length:100}, (_,i) => {
    const set = new Set();
    const el = {dataset:{i:String(i)},classList:{add:k=>set.add(k),remove:k=>set.delete(k),contains:k=>set.has(k)}};
    const img = {dataset:{src:'https://i.ytimg.com/vi/'+i+'/hqdefault.jpg'},attrs:{},closest:()=>el,hasAttribute(k){return k in this.attrs},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]},set src(v){this.attrs.src=v}};
    const bg = {dataset:{bg:img.dataset.src},style:{backgroundImage:''},closest:()=>el,removeAttribute(){this.style.backgroundImage=''}};
    return Object.assign(el,{img,bg});
  });
  const ctx = {slideEl:i=>slides[i],$: (q,el)=>q.includes('.bg')?el.bg:el.img,$$:q=>q.includes('.bg')?slides.map(x=>x.bg).filter(x=>x.style.backgroundImage):q.includes('.thumb')?slides.map(x=>x.img).filter(x=>x.hasAttribute('src')):slides.filter(x=>x.classList.contains('nearby'))};
  vm.createContext(ctx);
  vm.runInContext(app.slice(app.indexOf('function syncSlideBackgrounds('),app.indexOf('function renderFeed(')),ctx);
  for(const i of [0,1,2,40,99,97,0]){
    ctx.syncSlideBackgrounds(i);
    const expected=slides.filter((_,j)=>Math.abs(i-j)<=1).length;
    assert.equal(slides.filter(x=>x.img.hasAttribute('src')).length,expected);
    assert.equal(slides.filter(x=>x.bg.style.backgroundImage).length,expected);
    assert.equal(slides.filter(x=>x.classList.contains('nearby')).length,expected);
    assert.ok(slides[i].img.hasAttribute('src'));
  }
});
test('video prefetch respects hidden tab and low-data connection',()=>{
  for(const [hidden,connection,expected] of [[false,{},1],[true,{},0],[false,{saveData:true},0],[false,{effectiveType:'2g'},0],[false,{effectiveType:'4g'},1]]){
    let calls=0;
    const active={vid:'a'},spare={vid:null,p:{cueVideoById(){calls++},mute(){}}};
    const ctx={document:{hidden},navigator:{connection},S:{idx:0,list:[{platform:'youtube',id:'a'},{platform:'youtube',id:'b'}],players:[active,spare],active}};
    vm.createContext(ctx);
    vm.runInContext(app.slice(app.indexOf('function preloadNext('),app.indexOf('function onState('))+'\npreloadNext();',ctx);
    assert.equal(calls,expected);
  }
});
