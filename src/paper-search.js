// Read Zotero's existing full-text index. Never build a second index or alter attachments.

function paperPattern(word,sensitive){
  const value=word.replace(/[.*+?^$()|[\]\\]/g,"\\$&").replace(/\s+/g,"\\s+");
  return new RegExp("(?<![\\p{L}\\p{M}\\p{N}_])"+value+"(?![\\p{L}\\p{M}\\p{N}_])",sensitive?"u":"iu");
}
function paperSentence(raw,pattern){
  const text=raw.normalize();
  const hit=pattern.exec(text);
  if(!hit)return;
  const end=hit.index+hit[0].length;
  const breaks=/[.!?。！？]+["’”')\]]*(?=\s|$)/gu;
  let left=0,right=text.length;
  for(const m of text.matchAll(breaks)){
    if(m[0]==="." && /(?:\b(?:figs?|eqs?|al|dr|prof|no|vs|ref|e\.g|i\.e)|\b[A-Z])$/i.test(text.slice(Math.max(0,m.index-8),m.index)))continue;
    if(m.index>=end){right=m.index+m[0].length;break;}
    left=m.index+m[0].length;
  }
  const before=text.slice(Math.max(left,hit.index-45000),hit.index).replace(/\s+/gu," ").trimStart();
  const after=text.slice(end,Math.min(right,end+45000)).replace(/\s+/gu," ").trimEnd();
  return {before,match:hit[0].replace(/\s+/gu," "),after,sentence:before+hit[0].replace(/\s+/gu," ")+after};
}
async function paperCandidates(word,order,alive,scope){
  const token=word.match(/[\p{L}\p{N}]+/gu)?.sort((a,b)=>b.length-a.length)[0];
  if(!token)return [];
  let ids=await Zotero.FullText.findItemsWithContent?.(token);
  if(ids==null){
    const search=new Zotero.Search();
    search.addCondition("fulltextContent","contains",token);
    ids=await search.search();
  }
  const rows=[];
  for(let i=0;i<ids.length&&alive();i+=200){
    const items=await Zotero.Items.getAsync(ids.slice(i,i+200));
    const parents=[...new Set(items.filter(a=>a?.parentID&&a.isPDFAttachment()).map(a=>a.parentID))];
    if(parents.length)await Zotero.Items.getAsync(parents);
    for(const a of items){
      if(!a||a.deleted||!a.isPDFAttachment())continue;
      const p=a.parentID?Zotero.Items.get(a.parentID):a;
      if(!p||p.deleted)continue;
      if(scope&&![...p.getCollections(),...a.getCollections()].some(id=>scope.has(id)))continue;
      const year=Number(String(p.getField("date",true)||"").match(/\b\d{4}\b/)?.[0])||0;
      rows.push({id:a.id,parent:p.id,year,author:p.firstCreator||"",title:p.getField("title")||a.key});
    }
  }
  return rankPapers(rows,order,alive);
}
async function scanPapers(rows,pattern,max,alive,emit,progress,policy){
  const seen=new Set();
  let skipped=0,i=0;
  for(const row of rows){
    if(!alive()||(policy==="fallback"&&!row.marked&&seen.size&&rows[0].marked))break;
    if(++i%25===0){
      progress(i,rows.length);
      await new Promise(resolve=>setTimeout(resolve,0));
      if(!alive())break;
    }
    if(seen.has(row.parent))continue;
    let raw;
    try{
      const path=Zotero.FullText.getItemCacheFile(Zotero.Items.get(row.id)).path;
      raw=await Zotero.File.getContentsAsync(path);
    }catch{skipped++;continue;}
    if(!alive())break;
    if(!raw){skipped++;continue;}
    const context=paperSentence(raw,pattern);
    if(!context)continue;
    seen.add(row.parent);
    emit({...row,...context});
    if(max&&seen.size>=max)break;
  }
  return skipped;
}
// Only resolve real glyph coordinates on explicit open. No fabricated page numbers.
function paperLocation(chars,pattern,pageIndex){
  const pieces=Array.from(chars,wbGlyph);
  const hit=pattern.exec(pieces.join(""));
  if(!hit)return;
  let from=0,pos=0;
  while(from<pieces.length&&pos+pieces[from].length<=hit.index)pos+=pieces[from++].length;
  let to=from;
  while(to<pieces.length&&pos<hit.index+hit[0].length)pos+=pieces[to++].length;
  const rects=Array.from(chars).slice(from,to).map(g=>wbBox(g.rect)).filter(Boolean);
  if(rects.length)return {rects,from,to,pageIndex,pageLabel:String(pageIndex+1)};
}
function paperHitInput(row){
  const paper=vocabularyPaper(row.id);
  if(!paper)throw Error("文献已移除");
  const {title,libraryID,attachmentKey}=paper;
  return {paper,source:{title,libraryID,attachmentKey,kind:"indexed",pageLabel:"PDF",
    match:row.match,sentence:row.sentence}};
}
async function navigatePaperHit(reader,ref){
  // The outer tab may initialize before its PDF document.
  const deadline=Date.now()+12000;
  let view,pdf;
  do{
    const host=reader._internalReader;
    view=(host?._lastViewPrimary===false&&host._secondaryView)||host?._primaryView;
    pdf=view?._iframeWindow?.PDFViewerApplication?.pdfDocument;
    if(pdf?.numPages&&view.navigate)break;
    if(Date.now()>=deadline||reader._iframeWindow?.closed)throw Error("PDF 尚未就绪，请加载完成后再打开原文。");
    await new Promise(resolve=>setTimeout(resolve,100));
  }while(true);
  const clone=value=>copyIntoReaderRealm(reader._iframeWindow,value);
  const pattern=paperPattern(ref.match,true);
  for(let pageIndex=0;pageIndex<pdf.numPages;pageIndex++){
    let chars=view._pdfPages?.[pageIndex]?.chars;
    if(!chars?.length){
      const page=pdf.getPageData?await pdf.getPageData(clone({pageIndex})):
        await (await pdf.getPage(pageIndex+1)).getPageContent?.();
      chars=page?.chars;
    }
    const loc=chars?.length&&paperLocation(chars,pattern,pageIndex);
    if(!loc)continue;
    return view.navigate(clone({position:{rects:loc.rects,pageIndex}}),clone({ifNeeded:false,block:"center"}));
  }
  throw Error("已打开 PDF，但未定位到索引中的单词。");
}
