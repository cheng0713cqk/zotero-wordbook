// Resolve form clipping once per PDF document/page, even in split view.
const wbClipCache=new WeakMap();
const wbGlyphId=g=>JSON.stringify([g.c,...g.rect]);
function wbOutsideForms(content){
  const forms=new Map(),excluded=new Set();
  for(const obj of Array.from(content?.objects??[])){
    const box=wbBox(obj?.rect);
    if(obj?.type==="xobject" && box && Number.isFinite(obj.seq))forms.set(obj.seq,box);
  }
  if(forms.size)for(const glyph of Array.from(content.chars??[])){
    const box=wbBox(glyph?.rect);
    if(!box)continue;
    for(const id of Array.from(glyph.formXObjectSeqs??[])){
      const region=forms.get(id);
      if(region && [0,1].some(i=>box[i]>=region[i+2] || region[i]>=box[i+2])){
        excluded.add(wbGlyphId(glyph));
        break;
      }
    }
  }
  return excluded;
}
function wbClipping(pdf,index,notify){
  if(!pdf?.getPage)return new Set();
  if(!wbClipCache.has(pdf))wbClipCache.set(pdf,new Map());
  const map=wbClipCache.get(pdf);
  if(!map.has(index)){
    const state={pending:new Set()};
    map.set(index,state);
    Promise.resolve().then(()=>pdf.getPage(index+1)).then(page=>page?.getPageContent?.())
      .then(wbOutsideForms).catch(()=>new Set()).then(mask=>{
        state.mask=mask;
        for(const callback of state.pending)attempt(callback);
        state.pending.clear();
      });
  }
  const state=map.get(index);
  if(!state.mask && notify)state.pending.add(notify);
  return state.mask;
}
function* wbVisiblePages(reader,notify){
  for(const side of getReaderSelectionViews(reader)){
    const win=side.window,app=win.PDFViewerApplication,view=side.identity;
    if(!app?.pdfViewer)continue;
    for(const element of Array.from(win.document.querySelectorAll(".page[data-page-number]"))){
      const index=Number(element.dataset.pageNumber)-1;
      const glyphs=view._pdfPages?.[index]?.chars;
      if(!integer(index) || !glyphs?.length)continue;
      const bounds=element.getBoundingClientRect();
      if(bounds.top>win.innerHeight||bounds.left>win.innerWidth||bounds.bottom<0||bounds.right<0)continue;
      const matrix=app.pdfViewer.getPageView?.(index)?.viewport?.transform;
      if(!matrix)continue;
      const mask=wbClipping(app.pdfDocument,index,notify);
      if(!mask)continue;
      const page=wbSlice(view,index,0,glyphs.length);
      if(!page)continue;
      let prev;
      if(mask.size)for(const g of page.chars){
        if(mask.has(wbGlyphId(g))){
          g.ignorable=true;
          if(prev)prev.spaceAfter=true;
        }else prev=g;
      }
      const mode=view._themeColorScheme;
      const scheme=["light","dark"].includes(mode)?mode:win.document.documentElement.dataset.colorScheme;
      yield {element,chars:page.chars,dark:scheme==="dark",matrix:Array.from(matrix,Number).slice(0,6)};
    }
  }
}
function* wbTextBoxes(chars,range){
  let box;
  for(let i=range.from;i<range.to;i++){
    const ch=chars[i];
    if(!ch.ignorable){
      const bounds=ch.inlineRect;
      if(!box)box=bounds.slice();
      else for(let j=0;j<4;j++)box[j]=(j<2?Math.min:Math.max)(box[j],bounds[j]);
    }
    if(box && (ch.lineBreakAfter || ch.paragraphBreakAfter || i===range.to-1)){
      yield box;
      box=null;
    }
  }
}
function wbProject(box,matrix){
  const [x,y,u,v]=box,[a,b,c,d,h,k]=matrix;
  if(matrix.length!==6 || !(a*d-b*c) || !(u>x && v>y))return;
  const coords=[];
  for(const [i,j] of [[x,y],[u,y],[u,v],[x,v]]){
    const px=h+i*a+j*c,py=k+i*b+j*d;
    if(!Number.isFinite(px)||!Number.isFinite(py))return;
    coords.push(px+","+py);
  }
  return coords.join(" ");
}
function wbLayer(page,colors,words){
  const svg=tag=>page.element.ownerDocument.createElementNS("http://www.w3.org/2000/svg",tag);
  const layer=svg("svg");
  layer.setAttribute("class","zvb-notebook-marks");
  layer.setAttribute("aria-hidden","true");
  layer.setAttribute("focusable","false");
  Object.assign(layer.style,{position:"absolute",pointerEvents:"none",inset:"0",width:"100%",height:"100%",
    zIndex:"2",overflow:"hidden",mixBlendMode:page.dark?"plus-lighter":"multiply"});
  for(const hit of vocabularyMatches(page.chars,words)){
    for(const box of wbTextBoxes(page.chars,hit)){
      const points=wbProject(box,page.matrix);
      if(!points)continue;
      const area=svg("polygon");
      area.setAttribute("points",points);
      area.setAttribute("stroke","none");
      const ink=drawWB(area,colors.get(hit.word),hit.word);
      if(!ink)continue;
      if(ink!==area){
        // Preserve the full word as the hover target, even above a thin stroke.
        area.setAttribute("fill-opacity","0");
        area.setAttribute("data-hit","true");
        area.setAttribute("data-word",hit.word);
        layer.append(area);
      }
      layer.append(ink);
    }
  }
  return layer;
}
function wbWatchPage(win,markers){
  const off=[],update=markers.schedule;
  const dispose=()=>off.splice(0).reverse().forEach(fn=>attempt(fn));
  try{
    const doc=win.document;
    const Mutation=win.MutationObserver;
    const observer=new Mutation(records=>{
      for(const record of records){
        if(record.target.closest?.(".zvb-notebook-marks"))continue;
        const changed=Array.from(record.addedNodes).concat(Array.from(record.removedNodes));
        if(changed.length && changed.every(node=>node.classList?.contains("zvb-notebook-marks")))continue;
        update();return;
      }
    });
    off.push(()=>observer.disconnect());
    const viewer=doc.querySelector("#viewer");
    if(viewer)observer.observe(viewer,copyIntoReaderRealm(win,{subtree:true,childList:true}));
    observer.observe(doc.documentElement,copyIntoReaderRealm(win,{attributeFilter:["data-color-scheme","style"],attributes:true}));
    for(const [node,name] of [[win,"scroll"],[win,"resize"],[doc,"pagerendered"]]){
      node.addEventListener(name,update,true);
      off.push(()=>node.removeEventListener(name,update,true));
    }
    off.push(bindHover(win,markers));
    return dispose;
  }catch(error){dispose();throw error;}
}
class VocabularyMarkers {
  alive=true;
  overlays=[];
  geometryVersion=0;
  frames=new Map();
  clean=[];
  constructor(reader){
    this.reader=reader;
    try{
      this.clean.push(getVocabularyStore().subscribe(this.schedule));
      for(const name of ["vocabulary.markWords","opacity","highlightColor","hover","tagMode","paints","underlineOffset"]){
        const token=Zotero.Prefs.registerObserver(config.prefsPrefix+"."+name,this.schedule,true);
        this.clean.push(()=>Zotero.Prefs.unregisterObserver(token));
      }
      this.reconcile();
    }catch(error){this.destroy();throw error;}
  }
  schedule=()=>{
    if(!this.alive || this.job!==undefined)return;
    this.job=setTimeout(()=>{
      this.job=undefined;
      if(this.alive)attempt(()=>this.render());
    },120);
  };
  reconcile(){
    if(!this.alive)return;
    const live=new Set(getReaderSelectionViews(this.reader).map(side=>side.window));
    for(const [win,close] of this.frames)if(!live.has(win)){
      this.frames.delete(win);close();
    }
    for(const win of live)if(!this.frames.has(win))attempt(()=>this.frames.set(win,wbWatchPage(win,this)));
    this.schedule();
  }
  clear(){
    this.geometryVersion++;
    for(const layer of this.overlays.splice(0))attempt(()=>layer.remove());
  }
  render(){
    this.clear();
    if(!this.alive || getPref("vocabulary.markWords")!==true)return;
    const data=getVocabularyStore().data,styles=paints(),tags=new Map(),colors=new Map();
    for(const t of data.tags??[])tags.set(t.id,t);
    for(const item of data.entries)colors.set(item.word,paintFor(item,tags,styles));
    const words=[...colors.keys()].filter(w=>colors.get(w).style!=="none" && colors.get(w).opacity);
    if(!words.length)return;
    for(const page of wbVisiblePages(this.reader,this.schedule)){
      const layer=wbLayer(page,colors,words);
      if(!layer.childNodes.length)continue;
      page.element.append(layer);
      this.overlays.push(layer);
    }
  }
  destroy(){
    this.alive=false;
    clearTimeout(this.job);
    this.clean.splice(0).forEach(fn=>attempt(fn));
    this.frames.forEach(close=>attempt(close));
    this.frames.clear();
    this.clear();
  }
}
