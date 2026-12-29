// Wordbook module: capture
// Selection events supply a stable annotation even when the reader has cleared its live range.
function captureInput(reader, annotation) {
  const paper = vocabularyPaper(reader.itemID);
  if (!paper) return;
  const position = annotation?.position;
  const text = annotation?.text?.trim();
  const term = text && vocabularyTerm(text);
  if (text && !term) return;
  if (isSnapshotReader(reader)) {
    const views = getSnapshotSelectionViews(reader);
    const view = views.find(v=>v.active) || views[0];
    const selector = snapshotPosition(position);
    const part = selector && term ? {kind:"snapshot",position:selector,text,sentence:view?.sentence(selector,text) || text}
                                  : view?.selection();
    if (part) return vocabularyInput(reader,[part],"","auto");
    return;
  }
  if (!isPDFReader(reader)) return;
  const active = getActiveReaderSelectionView(reader);
  const ranges = active?.selection() || [];
  if (ranges.length>1 || position?.nextPageRects?.length) return;
  const range = ranges[0];
  let result;
  if (range && (!position || position.pageIndex===range.pageIndex)) {
    const candidate = vocabularyInput(reader,ranges,"","auto");
    if (candidate && (!term || wordKey(candidate.word,"")===wordKey(term.word,""))) result=candidate;
  }
  const rects = Array.from(position?.rects || [],rect=>Array.from(rect));
  if (!rects.length || !rects.every(rect=>rect.length===4 && rect.every(Number.isFinite))) return result;
  if (result) {
    result.source.rects=rects;
    return result;
  }
  if (!term || !Number.isSafeInteger(position.pageIndex) || position.pageIndex<0) return;
  const {libraryID,attachmentKey,title}=paper;
  const pageIndex=position.pageIndex;
  const pageLabel=String(annotation.pageLabel || pageIndex+1);
  return {...term,language:"auto",meaning:"",paper,source:{
    libraryID,attachmentKey,title,pageIndex,pageLabel,rects,from:0,to:text.length,
    byPosition:true,sentence:text
  }};
}

function previousEntry(entries, input) {
  const existing = findVocabularyEntry(entries,input.word,input.language,input.paper);
  if (existing) return existing;
  // Reuse an unambiguous imported language instead of duplicating an English entry as "auto".
  const candidates=entries.filter(e=>wordKey(e.word,"")===wordKey(input.word,""));
  return candidates.length===1 ? candidates[0] : undefined;
}
let deskReaderSelection;
function followReaderSelection(input) {
  if (!deskController?.isFollowing() || !input?.paper || !input.word) return;
  deskReaderSelection=input;
  const entry=previousEntry(getVocabularyStore().snapshot().entries,input);
  if(entry)deskController.follow(entry.id);
}

function followCollectedSelection(input,id){
  const latest=deskReaderSelection;
  if(latest&&input.paper&&latest.paper.libraryID===input.paper.libraryID&&
     latest.paper.attachmentKey===input.paper.attachmentKey&&wordKey(latest.word,"")===wordKey(input.word,""))
    deskController?.follow(id);
}

async function collectSelection(input) {
  const store=getVocabularyStore();
  const {id,createdAt}=await store.update(draft=>{
    const previousCount=draft.entries.length;
    const prior=previousEntry(draft.entries,input);
    if(input.createOnly&&prior)return {id:prior.id};
    const lang = prior?.language || input.language;
    const record = {...input, language:lang};
    // Reselecting an already saved position must not replace any user edits.
    const match=prior?.sources.find(s=>s.libraryID===input.source.libraryID &&
      s.attachmentKey===input.source.attachmentKey && s.pageIndex===input.source.pageIndex &&
      s.rects && JSON.stringify(s.rects)===JSON.stringify(input.source.rects));
    if (match) record.source=match;
    const id=collectWord(draft,record,Date.now()).id;
    if(input.tagIds?.length){
      const e=draft.entries.find(x=>x.id===id);
      e.tagIds=[...new Set([...(e.tagIds||[]),...input.tagIds.filter(x=>draft.tags?.some(t=>t.id===x))])];
      input.tagIds=[];
    }
    const createdAt=draft.entries.length>previousCount?draft.entries.find(entry=>entry.id===id)?.createdAt:undefined;
    return {id,createdAt};
  });
  followCollectedSelection(input,id);
  if(createdAt!==undefined)queueAutoAIForms(store,id,createdAt,input);
  return id;
}

function popupButton(doc, label, glyph, action) {
  const button=createHTMLElement(doc,"button");
  button.type="button";
  button.title=label;
  button.setAttribute("aria-label",label);
  button.style.cssText="display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:24px;width:auto;height:26px;flex:none;border:0;border-radius:5px;padding:3px 6px;cursor:pointer;background:var(--fill-quinary,rgba(128,128,128,.1));color:inherit;font:inherit";
  const svg=icon(doc,glyph);
  svg.setAttribute("width","15");
  svg.setAttribute("height","15");
  button.append(svg);
  button.addEventListener("mousedown",e=>e.preventDefault());
  button.addEventListener("click",e=>{
    e.preventDefault();
    e.stopPropagation();
    if (running) Promise.resolve().then(action).catch(report);
  });
  return button;
}
function showPopup({reader,doc,params,append}) {
  if (!running) return;
  const input=captureInput(reader,params?.annotation);
  if(!input&&deskController?.isFollowing()){
    const term=vocabularyTerm(params?.annotation?.text??"");
    if(term)followReaderSelection({...term,language:"auto",paper:vocabularyPaper(reader.itemID)});
  }
  if (!input) return;
  followReaderSelection(input);
  const session=connectReader(reader);
  if (!session) return;
  session.selected=input.word;
  session.markers?.schedule();
  const box=createHTMLElement(doc,"div");
  box.className="zvb-collect";
  box.style.cssText="display:flex;flex-wrap:wrap;align-items:center;gap:4px;max-width:100%;padding:4px 6px;font:12px/1.5 system-ui;color:var(--fill-primary,inherit)";
  const info=createHTMLElement(doc,"div");
  /* Keep the lookup text out of the reader popup's intrinsic width calculation. */
  info.style.cssText="flex-basis:100%;min-width:0;contain:inline-size;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text";
  info.setAttribute("role","status");
  info.hidden=true;
  const message=text=>{info.textContent=text;info.hidden=!text;};
  const store=getVocabularyStore();
  let busy=false, pending, cancelled=false;
  const find=()=>previousEntry(store.snapshot().entries,input);
  const match=e=>e?.sources.find(s=>sourceKey(s)===sourceKey(input.source) ||
    (s.rects && s.libraryID===input.source.libraryID && s.attachmentKey===input.source.attachmentKey &&
     s.pageIndex===input.source.pageIndex && JSON.stringify(s.rects)===JSON.stringify(input.source.rects)));
  const status=()=>{
    const e=find(), saved=match(e);
    caption.textContent=saved?tr("已收藏","Saved"):e?tr("补充出处","Add source"):tr("收藏","Save");
    bookmark.title=saved?tr("取消收藏","Remove"):vt("collect");
    bookmark.setAttribute("aria-label",bookmark.title);
    bookmark.style.color=saved?"var(--accent-blue,#3578da)":"inherit";
    const text=(e?.edited && e.meaning)||input.meaning||(e && vocabularyMeaning(e,input.paper));
    if(text) message(dictionaryMarkdownPreview(text).slice(0,450));
    else if(saved) message(tr("待补充释义","Definition pending"));
  };
  const run=async fn=>{
    if(busy)return;
    busy=bookmark.disabled=true;
    try{await fn();status();refreshTags();}
    catch(err){report(err);message(vt("save-error"));}
    finally{busy=bookmark.disabled=false;}
  };
  const translate=async()=>{
    if(!Zotero.PDFTranslate?.api?.translate) return;
    if(!pending){
      message(tr("查词中…","Looking up…"));
      pending=lookup(input.word,reader.itemID).then(r=>{
        if(!r.meaning)throw Error("empty");
        input.meaning=r.meaning;status();
      }).catch(()=>message(tr("查词失败，可重新查词或手填释义","Lookup failed. Retry or enter manually."))).finally(()=>pending=null);
    }
    await pending;
  };
  const bookmark=popupButton(doc,vt("collect"),"bookmarked",()=>run(async()=>{
    const entry=find(),source=match(entry);
    cancelled=true;
    if(source){
      if(entry.sources.length===1 && (entry.edited||entry.note||entry.forms||entry.tagIds?.length) &&
         !Services.prompt.confirm(reader._window,vt("title"),tr("取消最后一处收藏会将整个词条移入回收站。继续吗？","Removing the last source moves this entry to the trash. Continue?")))return;
      const removed=await store.update(d=>{
        const e=d.entries.find(x=>x.id===entry.id);
        if(!e || JSON.stringify(e)!==JSON.stringify(entry))return;
        if(e.sources.length===1){
          d.entries.splice(d.entries.indexOf(e),1);
          return {trashId:trashVocabularyEntry(d,e)};
        }
        e.sources=e.sources.filter(x=>sourceKey(x)!==sourceKey(source));
        return {};
      });
      if(removed){
        message("");
        const undo = removed.trashId
          ? () => undoTrash(doc,store,[removed.trashId])
          : () => store.update(d=>{
            const e=d.entries.find(x=>x.id===entry.id);
            if(e&&!e.sources.some(x=>sourceKey(x)===sourceKey(source)))e.sources.push(source);
          });
        const label = removed.trashId ? tr("已移入回收站","Moved to trash") : tr("已取消收藏","Removed");
        offerUndo(doc,label,undo,()=>{status();refreshTags();});
      }
      return;
    }
    if(!input.meaning && !entry?.edited && !entry?.meaning && (pending||getPref("saveLookup")))await translate();
    if(running)await collectSelection(input);
  }));
  const caption=createHTMLElement(doc,"span");
  bookmark.append(caption);
  const actions=createHTMLElement(doc,"div");
  actions.style.cssText="display:flex;align-items:center;gap:4px;flex-wrap:nowrap;max-width:100%";
  actions.append(bookmark);
  box.append(actions);
  if(Zotero.PDFTranslate?.api?.translate){
    const search=popupButton(doc,tr("查词","Look up"),"search",()=>query(true));
    search.append(doc.createTextNode(tr("查词","Look up")));
    actions.append(search);
  }
  async function query(manual){
    if(pending||busy||!running||!session.alive||!box.isConnected)return;
    if(!manual && (cancelled||input.meaning||find()?.meaning||find()?.edited))return;
    if(manual)cancelled=false;
    await translate();
    if(!running||!input.meaning||busy||cancelled||!box.isConnected)return;
    const e=find();
    if((match(e)&&!e.edited)||(getPref("vocabulary.autoCollect")&&!input.manualOnly&&!match(e)))
      await run(()=>collectSelection(input));
  }
  const openWordbook=popupButton(doc,vt("title"),"notebookText",()=>openVocabularyNotebook(reader,find()?.id));
  openWordbook.append(doc.createTextNode(vt("title")));
  actions.append(openWordbook);
  box.append(info);
  let tagSave;
  const refreshTags=tagBar(box,find,null,input,()=>tagSave??=(async()=>{
    cancelled=true;
    if(!input.meaning && (pending||getPref("saveLookup")))await translate();
    if(!running)throw Error("插件已关闭");
    await collectSelection(input);status();
  })().finally(()=>tagSave=null),actions);
  status();
  append(box);
  if(getPref("autoLookup"))setTimeout(()=>query(false).catch(report),300);
}
const sessions = new Map();
