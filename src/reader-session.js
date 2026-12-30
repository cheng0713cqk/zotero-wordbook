function connectReader(reader) {
  if (!running || (!isPDFReader(reader) && !isSnapshotReader(reader))) return;
  const doc=getReaderOuterDocument(reader);
  if (!doc?.body) return;
  let current=sessions.get(reader);
  if (current?.doc===doc) {current.reconcile();return current;}
  current?.destroy();
  const listeners=new Set();
  const onKey=async event=>{
    if (event.repeat || event.defaultPrevented || event.isComposing ||
        event.target?.closest?.("textarea,input,[contenteditable=true]") ||
        !matchesVocabularyShortcut(event,getPref("shortcut"))) return;
    const selection=captureInput(reader);
    if (!selection) return;
    followReaderSelection(selection);
    event.preventDefault();
    event.stopPropagation();
    try {
      const e=previousEntry(getVocabularyStore().snapshot().entries,selection);
      if(getPref("saveLookup")&&!e?.meaning&&!e?.edited&&Zotero.PDFTranslate?.api?.translate){
        try{selection.meaning=(await lookup(selection.word,reader.itemID)).meaning;}catch{}
      }
      if(!running)return;
      const id=await collectSelection(selection);
      if (current.alive) await openVocabularyNotebook(reader,id);
    } catch (e) {
      report(e);
      if (current.alive) Services.prompt.alert(reader._window,vt("title"),vt("save-error"));
    }
  };
  const key=event=>{
    if(highlightHotkey(event,reader._window?.document||doc))return;
    if(paperHotkey(event,reader._window?.document||doc))return;
    if(matchesVocabularyShortcut(event,getPref("deskShortcut"))){event.preventDefault();openDesk();return;}
    onKey(event).catch(report);
  };
  let followTimer;
  const followSelection=event=>{
    if(!deskController?.isFollowing())return;
    const win=event.currentTarget;
    clearTimeout(followTimer);
    followTimer=setTimeout(()=>{
      if(!current.alive||!deskController?.isFollowing())return;
      attempt(()=>{
        const input=captureInput(reader);
        if(input){
          followReaderSelection(input);
          return;
        }
        const selected=win.getSelection()?.toString();
        const term=selected&&vocabularyTerm(selected);
        if(term)followReaderSelection({...term,language:"auto",paper:vocabularyPaper(reader.itemID)});
      });
    },70);
  };
  const handlers=[["keydown",key],["pointerup",followSelection],["keyup",followSelection]];
  function unlisten(win){
    for(const [type,handler] of handlers)attempt(()=>win.removeEventListener(type,handler,true));
    listeners.delete(win);
  }
  function listen(win){
    listeners.add(win);
    try{
      for(const [type,handler] of handlers)win.addEventListener(type,handler,true);
    }catch(error){
      unlisten(win);
      report(error);
    }
  }
  let timer;
  const schedule=()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>{if(current.alive) attempt(()=>current.reconcile());},120);
  };
  const destroy=()=>{
    if (!current.alive) return;
    current.alive=false;
    sessions.delete(reader);
    clearTimeout(timer);
    attempt(()=>current.markers?.destroy());
    doc.removeEventListener("load",schedule,true);
    doc.defaultView?.removeEventListener("unload",destroy);
    clearTimeout(followTimer);
    for (const win of listeners) unlisten(win);
    for (const node of doc.querySelectorAll(".zvb-collect")) node.remove();
    closeDetachedVocabulary(reader);
  };
  current={doc,selected:"",alive:true,destroy,reconcile(){
    const views=isPDFReader(reader) ? getReaderSelectionViews(reader) : getSnapshotSelectionViews(reader);
    const live=new Set([doc.defaultView,...views.map(v=>v.window)]);
    for(const win of listeners)if(!live.has(win))unlisten(win);
    for(const win of live)if(win&&!listeners.has(win))listen(win);
    if (current.markers) attempt(()=>current.markers.reconcile());
  }};
  sessions.set(reader,current);
  doc.defaultView?.addEventListener("unload",destroy);
  doc.addEventListener("load",schedule,true);
  if (isPDFReader(reader)) current.markers=attempt(()=>new VocabularyMarkers(reader,()=>current.selected));
  current.reconcile();
  return current;
}

