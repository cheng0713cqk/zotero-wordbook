const assert=require("node:assert/strict"),test=require("node:test"),vm=require("node:vm");
const {assemble,root,read}=require("./load.cjs");
function runtime(Zotero={}){
  const {parts,order}=assemble();
  const js=order.slice(0,-1).map(name=>parts.get(name)??read(root,"src",name)).join("\n");
  const names="captureInput,openVocabularySource,wbUnderlineOffset,wbClampOffset,wbProject,wbLayer,wbOutsideForms,wbClipping,getSnapshotSelectionViews,VocabularyMarkers";
  return vm.runInNewContext('(function(){"use strict";\n'+js.replace("return {start,stop,attach:","return {"+names+",start,stop,attach:")+"\n})()",{
    Zotero:{locale:"zh-CN",Prefs:{get:()=>undefined},...Zotero},
    Components:{utils:{cloneInto:obj=>structuredClone(obj)}},setTimeout,clearTimeout
  });
}
const item={id:4,key:"KEY",libraryID:1,isAttachment:()=>true,getField:()=>"Test"};
const Items={get:()=>item,getByLibraryAndKey:()=>item};
function reader(view,type="pdf"){
  return {itemID:4,_iframeWindow:{},_internalReader:{_type:type,_lastViewPrimary:false,_secondaryView:view}};
}
const chars=Array.from("We work.",(c,i)=>({c,rect:[i,0,i+1,1]}));
test("backward selection in secondary PDF pane retains sentence and label",()=>{
  const api=runtime({Items});
  const r=reader({_pdfPages:[{chars}],_selectionRanges:[{position:{pageIndex:0},anchorOffset:7,headOffset:3}],
    _getPageLabel:()=>"iii",_iframeWindow:{document:{body:{}}}});
  const x=api.captureInput(r);
  assert.equal(x.word,"work");
  assert.equal(x.source.sentence,"We work.");
  assert.equal(x.source.pageLabel,"iii");
  assert.equal(x.source.rects.length,4);
  assert.equal(api.captureInput(r,{position:{nextPageRects:[[1,2,3,4]]}}),undefined);
});
test("snapshot selector resolves the exact sentence",()=>{
  const text={nodeType:3,data:"First. We work."};
  const range={startContainer:text,endContainer:text,startOffset:10,endOffset:14,toString:()=>"work"};
  const win={document:{body:{}},getSelection:()=>({rangeCount:1,getRangeAt:()=>range})};
  const r=reader({_iframeWindow:win,toSelector:()=>({type:"TextPositionSelector",start:10,end:14})},"snapshot");
  const result=runtime({Items}).captureInput(r);
  assert.equal(result.source.kind,"snapshot");
  assert.equal(result.source.sentence,"We work.");
});
test("source navigation waits for view initialization and uses secondary view",async()=>{
  let target;
  const v={navigate:({position})=>{target=position;}};
  const r=reader(v);
  r._iframeWindow=null;
  v.initializedPromise=new Promise(resolve=>setImmediate(()=>{r._iframeWindow={};resolve();}));
  const api=runtime({Items,Reader:{open:async()=>r},getMainWindow:()=>({})});
  const ref={libraryID:1,attachmentKey:"KEY",pageIndex:3,rects:[[1,2,3,4]]};
  await api.openVocabularySource(ref);
  assert.deepEqual(target,{pageIndex:3,rects:ref.rects});
});
test("rotated, degenerate, clipped and underlined glyphs",()=>{
  const api=runtime();
  assert.equal(api.wbProject([0,0,2,3],[0,1,-1,0,4,0]),"4,0 4,2 1,2 1,0");
  assert.equal(api.wbProject([0,0,2,3],[0,0,0,1,0,0]),undefined);
  const clipped=api.wbOutsideForms({objects:[{seq:1,type:"xobject",rect:[5,5,6,6]}],chars:[{...chars[0],formXObjectSeqs:[1]}]});
  assert.equal(clipped.size,1);
  const doc={createElementNS:(_,type)=>({ownerDocument:doc,type,style:{},children:[],append(n){this.children.push(n);},
    setAttribute(k,v){this[k]=String(v);},getAttribute(k){return this[k];}})};
  const page={element:{ownerDocument:doc},chars:chars.map(g=>({...g,inlineRect:g.rect})),matrix:[1,0,0,1,0,0]};
  for(const style of ["solid","dash","wave","background"]){
    const layer=api.wbLayer(page,new Map([["work",{style,width:1,color:"#000000",opacity:50}]]),["work"]);
    assert.equal(layer.children.length,style==="background"?1:2);
    const area=layer.children[0];
    assert.equal(area["data-word"],"work");
    assert.equal(area.points,"3,0 7,0 7,1 3,1");
    if(style!=="background")assert.equal(area["data-hit"],"true");
  }
});

test("offset preferences retain old pixels and support signed half-pixels",()=>{
  const prefs={underlineOffset:0};
  const api=runtime({Prefs:{get:key=>prefs[key.split(".").pop()]}});
  assert.equal(api.wbUnderlineOffset(),0);
  prefs.underlineOffset=6;
  assert.equal(api.wbUnderlineOffset(),6);
  for(const n of [-22,-9,0,7,22]){
    prefs.underlineHalfPixels=n;
    assert.equal(api.wbUnderlineOffset(),Math.min(10,Math.max(-10,n/2)));
  }
  assert.equal(api.wbClampOffset(-2.6),-2.5);
});
test("underline offset scales along the page normal without moving hover or fill",()=>{
  const api=runtime({Prefs:{get:k=>k.endsWith(".underlineHalfPixels")?-5:undefined}});
  const doc={createElementNS:(_,type)=>({ownerDocument:doc,type,style:{},children:[],append(n){this.children.push(n);},
    setAttribute(k,v){this[k]=String(v);},getAttribute(k){return this[k];}})};
  for(const zoom of [0.5,1,1.25,2]){
    for(const rotated of [false,true]){
      const matrix=rotated?[0,zoom,zoom,0,0,0]:[zoom,0,0,-zoom,0,20];
      const page={zoom,element:{ownerDocument:doc},chars:chars.map(g=>({...g,inlineRect:g.rect})),matrix};
      for(const style of ["solid","dash","wave","background"]){
        const [box,path]=api.wbLayer(page,new Map([["work",{style,width:1,color:"#000000",opacity:60}]]),["work"]).children;
        assert.equal(box.points,api.wbProject([3,0,7,1],matrix));
        if(style==="background"){assert.equal(path,undefined);continue;}
        assert.equal(box["data-hit"],"true");
        assert.equal(path.transform,rotated?"translate("+2.5*zoom+" "+3*zoom+") rotate(90)":"translate("+3*zoom+" "+(20-2.5*zoom)+") rotate(0)");
      }
    }
  }
});
