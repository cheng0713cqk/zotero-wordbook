// Zotero reader boundary: normalize the active frame before reading content.
const isPDFReader=r=>r?._internalReader?._type==="pdf";
const isSnapshotReader=r=>r?._internalReader?._type==="snapshot";
const getReaderOuterDocument=r=>r?._iframeWindow?.document;
const getReaderInstances=(api=Zotero.Reader)=>Array.from(api?._readers??[]).filter(r=>r && typeof r==="object");
function getWindowReader(win){
  const tabs=win?.Zotero_Tabs;
  if(tabs?.selectedType==="reader" && tabs.selectedID) return Zotero.Reader.getByTabID(tabs.selectedID);
}
function copyIntoReaderRealm(frame,value){
  return frame ? Components.utils.cloneInto(value,frame) : value;
}
function wbSides(reader){
  const host=reader?._internalReader;
  if(!host)return [];
  return ["primary","secondary"].flatMap((side,i)=>{
    const base="_"+side;
    const mode=host[base+"SDTView"];
    const identity=mode??host[base+"View"];
    if(!identity)return [];
    return [{identity,active:(host._lastViewPrimary===false)===(i===1),mode:!!mode,
      window:identity._iframeWindow,frame:identity._iframe}];
  });
}
function wbBox(value){
  if(value?.length!==4)return;
  const coords=Array.from(value);
  if(coords.every(Number.isFinite))return coords;
}
function wbSlice(view,pageIndex,start,end){
  const rows=view._pdfPages?.[pageIndex]?.chars;
  if(!rows || !integer(start) || !integer(end) || start>=end || end>rows.length)return;
  const chars=[];
  for(let pos=start;pos<end;pos++){
    const glyph=rows[pos];
    if(typeof glyph?.c!=="string")return;
    const rect=wbBox(glyph.rect), inlineRect=wbBox(glyph.inlineRect??rect);
    if(!rect||!inlineRect)return;
    const local={rect,inlineRect,c:glyph.c,rotation:glyph.rotation};
    for(const field of ["ignorable","spaceAfter","paragraphBreakAfter","lineBreakAfter"])local[field]=glyph[field]===true;
    chars.push(local);
  }
  return {chars,from:start,to:end,pageIndex,pageEnd:end===rows.length,
    pageLabel:String(view._getPageLabel?.(pageIndex,true)||pageIndex+1)};
}
function wbTextRange(frame){
  const s=frame.getSelection();
  if(s?.rangeCount===1 && !s.isCollapsed)return s.getRangeAt(0);
}
function wbModeSelection(view,win){
  const range=wbTextRange(win);
  if(!range)return [];
  const selector=view.toSelector?.(range);
  if(!integer(selector?.pageIndex))return [];
  const root=range.commonAncestorContainer,doc=win.document,chars=[];
  const walker=doc.createTreeWalker(root,win.NodeFilter.SHOW_TEXT);
  let node=root.nodeType===3?root:walker.nextNode();
  const cursor=doc.createRange();
  for(;node;node=walker.nextNode()){
    if(!range.intersectsNode(node))continue;
    let i=range.startContainer===node?range.startOffset:0;
    const stop=range.endContainer===node?range.endOffset:node.length;
    for(const c of node.data.slice(i,stop)){
      const last=chars.at(-1);
      cursor.setStart(node,i);
      i+=c.length;
      if(/\s/.test(c)){if(last)last.spaceAfter=true;continue;}
      cursor.setEnd(node,i);
      const b=cursor.getBoundingClientRect();
      if(!b.width&&!b.height)continue;
      if(last && Math.abs(last.rect[1]-b.top)>1)last.lineBreakAfter=true;
      const rect=[b.left,b.top,b.right,b.bottom];
      chars.push({c,rect,inlineRect:rect});
    }
  }
  const pageIndex=selector.pageIndex;
  return chars.length?[{chars,pageIndex,from:0,to:chars.length,pageEnd:false,
    pageLabel:String(view.getAnnotationMeta?.(selector)?.pageLabel||pageIndex+1)}]:[];
}
function getReaderSelectionViews(reader){
  if(!isPDFReader(reader))return [];
  return wbSides(reader).filter(side=>side.window?.document?.body).map(side=>{
    const v=side.identity;
    return {...side,selection(){
      if(side.mode)return wbModeSelection(v,side.window);
      const pieces=[];
      for(const range of Array.from(v._selectionRanges??[])){
        const page=range.position?.pageIndex;
        if(!integer(page)||range.collapsed)continue;
        const [start,end]=[range.headOffset,range.anchorOffset].sort((a,b)=>a-b);
        const piece=wbSlice(v,page,start,end);
        if(piece)pieces.push(piece);
      }
      return normalizeFragments(pieces);
    }};
  });
}
function getActiveReaderSelectionView(reader){
  return getReaderSelectionViews(reader).find(side=>side.active);
}
function wbSentence(range,fallback){
  const node=range?.startContainer;
  if(node?.nodeType!==3 || node!==range.endContainer)return fallback;
  let pos=Math.max(0,range.startOffset-512);
  for(const phrase of splitSentences(node.data.slice(pos,range.endOffset+512))){
    const next=pos+phrase.length;
    if(pos<=range.startOffset && next>=range.endOffset)return phrase.trim()||fallback;
    pos=next;
  }
  return fallback;
}
function getSnapshotSelectionViews(reader){
  if(!isSnapshotReader(reader))return [];
  return wbSides(reader).filter(s=>s.window?.document?.body).map(side=>{
    const view=side.identity;
    return {...side,selection(){
      const tool=view._tool?.type;
      if(tool && tool!=="pointer")return;
      const range=wbTextRange(side.window);
      const text=range?.toString().trim();
      if(!text)return;
      const position=snapshotPosition(view.toSelector?.(range));
      if(position)return {text,kind:"snapshot",position,sentence:wbSentence(range,text)};
    },sentence(position,text){
      try{return wbSentence(view.toDisplayedRange?.(copyIntoReaderRealm(reader._iframeWindow,position)),text);}
      catch{return text;}
    }};
  });
}
function vocabularyPaper(id){
  const items=Zotero.Items;
  const attachment=id && items?.get?.(id);
  if(!attachment || attachment.deleted)return;
  const parent=attachment.parentID?items.get(attachment.parentID):undefined;
  const siblingKeys=parent?.getAttachments?.(false)?.map(n=>items.getLibraryAndKeyFromID(n))
    .filter(ref=>ref?.libraryID===attachment.libraryID).map(ref=>ref.key);
  return {siblingKeys,libraryID:attachment.libraryID,parentKey:parent?.key,attachmentKey:attachment.key,
    title:String((parent||attachment).getField("title")||attachment.key)};
}
function vocabularySourceIconName(ref){
  try{
    const a=Zotero.Items.getByLibraryAndKey(ref.libraryID,ref.attachmentKey);
    if(a&&!a.deleted){
      const p=a.parentID && Zotero.Items.get(a.parentID);
      return ((p&&!p.deleted)?p:a).getItemTypeIconName?.()||"document";
    }
  }catch{}
  return "document";
}
function vocabularyInput(reader,parts,meaning,language){
  if(parts.length!==1)return;
  const part=parts[0], term=vocabularyTerm(selectionText(parts));
  if(!term || term.word.length>256)return;
  const paper=vocabularyPaper(reader.itemID);
  if(!paper)return;
  const {libraryID,title,attachmentKey}=paper;
  const source={title,attachmentKey,libraryID};
  if(part.kind==="snapshot"){
    Object.assign(source,{position:part.position,sentence:part.sentence,kind:"snapshot"});
  }else{
    const {pageLabel,pageIndex,from,to}=part;
    const view=getActiveReaderSelectionView(reader)?.identity;
    const count=view?._pdfPages?.[pageIndex]?.chars?.length;
    const page=count && wbSlice(view,pageIndex,0,count);
    let sentence=fragmentText(part);
    if(page){
      const bounds=expandOffsets(page.chars,from,to,false);
      sentence=fragmentText({chars:page.chars.slice(bounds.from,bounds.to)})||sentence;
    }
    Object.assign(source,{sentence,pageIndex,pageLabel,from,to,rects:part.chars.map(g=>g.rect.slice())});
  }
  return {...term,paper,source,meaning,language:language||"auto"};
}
async function openVocabularySource(ref){
  const attachment=Zotero.Items.getByLibraryAndKey(ref.libraryID,ref.attachmentKey);
  if(!attachment || attachment.deleted || !attachment.isAttachment())throw Error("Vocabulary source is unavailable");
  const main=Zotero.getMainWindow(), tabs=main?.Zotero_Tabs;
  const tab=tabs?.getTabIDByItemID?.(attachment.id);
  const select=(list,key)=>list?.select(key,true,{skipFocus:true});
  let reader;
  if(tab){
    select(tabs,tab);
    await tabs.getLoadPromise?.(tab);
    reader=Zotero.Reader.getByTabID(tab);
  }else{
    reader=await Zotero.Reader.open(attachment.id,undefined,{window:main,openInBackground:ref.kind!=="indexed"});
  }
  if(!reader)throw Error("Reader unavailable");
  await reader._initPromise;
  const owner=reader._window||main;
  if(reader.tabID)select(owner?.Zotero_Tabs,reader.tabID);
  owner?.focus?.();
  if(ref.kind==="indexed")return navigatePaperHit(reader,ref);
  const sides=wbSides(reader);
  const view=(sides.find(side=>side.active)||sides[0])?.identity;
  await view?.initializedPromise;
  const frame=reader._iframeWindow;
  if(!frame || !view?.navigate)throw Error("Reader view unavailable");
  const clone=value=>copyIntoReaderRealm(frame,value);
  let position;
  if(ref.kind==="snapshot"){
    position=ref.position;
    if(!isSnapshotReader(reader)|| !view.toDisplayedRange?.(clone(position)))throw Error("Snapshot source is unavailable");
  }else position={rects:ref.rects,pageIndex:ref.pageIndex};
  await view.navigate(clone({position}),clone({ifNeeded:false,block:"center"}));
}
