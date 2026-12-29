const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {assemble}=require("./load.cjs");
function fixture(oldSource,size=2,repeat=1){
  const {order,parts}=assemble();
  if(oldSource)parts.set("marks.js",oldSource);
  const code=order.slice(0,-1).map(n=>parts.get(n)).join("\n").split("return {start,stop,attach:")[0];
  const timers=new Map(),counts={matches:0,layers:0,replaced:0};
  const data={entries:Array.from({length:size},(_,i)=>({word:i?"term"+i:"absorption"}))};
  const paint={color:"red",opacity:60,width:1,style:"wave"};
  const docs={documentElement:{dataset:{}},querySelectorAll:()=>elements,createElementNS(ns,type){
    if(type==="svg")counts.layers++;
    return {type,ownerDocument:docs,style:{},childNodes:[],append(x){this.childNodes.push(x)},
      setAttribute(k,v){this[k]=String(v)},getAttribute(k){return this[k]},remove(){this.parentNode=null}};
  }};
  const elements=[1,2,3].map((n,i)=>({dataset:{pageNumber:n},ownerDocument:docs,top:i*500,
    getBoundingClientRect(){return {left:0,right:400,top:this.top,bottom:this.top+500}},
    append(layer){layer.parentNode=this},replaceChild(layer,old){assert.equal(old.parentNode,this);old.remove();this.append(layer);counts.replaced++}
  }));
  const view={_pdfPages:elements.map(()=>({chars:Array.from("absorption of light in the sample. ".repeat(repeat),(c,i)=>({c,rect:[i%35,0,i%35+1,1]}))}))};
  const pdfViewer={currentScale:1,getPageView(){const z=this.currentScale;return {scale:z,viewport:{width:z*400,height:z*500,transform:[z,0,0,-z,0,z*500]}}}};
  const side={identity:view,window:{document:docs,innerWidth:800,innerHeight:900,PDFViewerApplication:{pdfViewer}}};
  const markers=vm.runInNewContext("(function(){"+code+`
    getReaderSelectionViews=()=>[side];getVocabularyStore=()=>({data,subscribe:()=>()=>{}});paints=()=>({learning:paint});
    const original=vocabularyMatches;
    vocabularyMatches=(...args)=>{counts.matches++;return original(...args)};
    class Demo extends VocabularyMarkers{reconcile(){}}
    return new Demo({});
  })()`,{side,paint,data,counts,Zotero:{locale:"zh",Prefs:{get(){},registerObserver(){},unregisterObserver(){}}},
    Services:{},setTimeout(fn,ms){timers.set(fn,ms);return fn},clearTimeout(fn){timers.delete(fn)}});
  return {markers,data,view,paint,counts,elements,pdfViewer,timers};
}
if(!process.env.WB_MARK_BENCH){
  test("zoom reuses boxes, scroll reuses SVG, changes invalidate only the relevant cache",()=>{
    const {markers:m,counts:c,elements,view,pdfViewer,paint,data}=fixture();
    m.render();assert.equal(c.matches,2);
    const layer=m.overlays[0];assert.equal(layer.viewBox,"0 0 400 500");
    assert.equal(layer.preserveAspectRatio,"none");
    m.render();assert.equal(m.overlays[0],layer);
    pdfViewer.currentScale=2;m.render();
    assert.equal(m.overlays[0].viewBox,"0 0 800 1000");
    assert.equal(c.replaced,2);assert.equal(c.matches,2);
    paint.color="blue";m.render();assert.equal(c.matches,2);assert.equal(c.replaced,4);
    elements[0].top=-600;elements[2].top=600;m.render();
    assert.equal(c.matches,3);assert.equal(c.layers,7);assert.equal(m.overlays.length,2);
    view._pdfPages[1].chars=[...view._pdfPages[1].chars];m.render();assert.equal(c.matches,4);
    data.entries=[{word:"light"}];m.render();assert.equal(c.matches,6);
    data.entries=[];m.render();assert.equal(m.overlays.length,0);m.destroy();
  });
  test("continuous scale changes postpone precision repaint and teardown cancels it",()=>{
    const {markers:m,timers}=fixture();let draws=0;m.render=()=>draws++;
    for(let i=0;i<30;i++){m.zoomChanged();m.schedule()}
    assert.equal(timers.size,1);const [[cb,ms]]=timers;assert.equal(ms,180);
    timers.delete(cb);cb();assert.equal(draws,1);
    m.zoomChanged();m.destroy();assert.equal(timers.size,0);
  });
}else{
  const old=require("node:fs").readFileSync(process.env.WB_MARK_BENCH,"utf8");
  for(const [label,source] of [["old",old],["new",null]]){
    const {markers:m,counts:c,pdfViewer:v}=fixture(source,1000,100);
    m.render();assert.equal(m.overlays.length,2);assert.equal(m.overlays[0].childNodes.length,200);
    for(const scenario of ["scroll","zoom"]){
      const before={...c},t=performance.now();
      for(let i=1;i<=20;i++){if(scenario==="zoom")v.currentScale=1+i/20;m.render()}
      console.log(label,scenario,(performance.now()-t).toFixed(1),"ms",c.matches-before.matches,"matches",c.layers-before.layers,"layers");
    }
  }
}
