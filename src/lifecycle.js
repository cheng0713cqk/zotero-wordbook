// Wordbook module: lifecycle
const windows=new Map();
let running=false;
let wordbookHeaderIcon, wordbookSidenavIcon;
let tabObserver;

function attach(win) {
  if (!running || !win || win.closed || windows.has(win)) return;
  const release=startVocabularyNotebook(win);
  const doc=win.document;
  const menu=doc.getElementById("menu_ToolsPopup");
  const item=menu && doc.createXULElement("menuitem");
  if (item) {
    item.id="zvb-open-wordbook";
    item.setAttribute("label",tr("打开单词本","Open Wordbook"));
    item.addEventListener("command",()=>openVocabularyNotebookForWindow(win).catch(report));
    menu.append(item);
  }
  const manager=menu&&doc.createXULElement("menuitem");
  if(manager){
    manager.id="zvb-manage";manager.setAttribute("label","单词本管理");
    manager.addEventListener("command",()=>openDesk());menu.append(manager);
  }
  const shortcut=e=>{if(!e.repeat&&!e.isComposing&&matchesVocabularyShortcut(e,getPref("deskShortcut"))){e.preventDefault();openDesk();}};
  win.addEventListener("keydown",shortcut,true);
  windows.set(win,()=>{
    win.removeEventListener("keydown",shortcut,true);manager?.remove();
    item?.remove();
    detached.get(win)?.();
    release();
    windows.delete(win);
  });
  ensureItemPaneLocalization(win,paneLocale);
  if (!nativeSection && Zotero.ItemPaneManager)
    nativeSection=registerNotebookSection(win,Zotero.ItemPaneManager,getVocabularyStore());
}

async function start() {
  if (running) return;
  running=true;
  await Zotero.initializationPromise;
  [wordbookHeaderIcon, wordbookSidenavIcon] = await Promise.all([16, 20].map(size => Zotero.Plugins.resolveURI(config.addonID, "wordbook-" + size + ".svg")));
  if (!running) return;
  if (Zotero.PreferencePanes) {
    Zotero.WordbookSettings=renderPreferences;
    try { await Zotero.PreferencePanes.register({id:"zvb-settings",pluginID:config.addonID,label:vt("title"),src:"preferences.xhtml",image:"wordbook.svg"}); }
    catch(e){report(e);}
  }
  const store=getVocabularyStore();
  await store.load().catch(report);
  if (!running) return;
  for (const win of Zotero.getMainWindows()) attempt(()=>attach(win));
  bindReaderEvents();
}
async function stop() {
  running=false;
  for(const token of queuedAutoAIForms.values())token.controller?.abort();
  queuedAutoAIForms.clear();
  for(const job of manualAIForms.values())job.controller?.abort();
  manualAIForms.clear();
  autoAIQueue=Promise.resolve();
  deskWindow?.close();chromeDesk?.destruct();chromeDesk=null;
  if (Zotero.WordbookSettings===renderPreferences) delete Zotero.WordbookSettings;
  for(const close of [...layers])close();
  for(const close of [...toastClosers]) close();
  releaseReaderEvents();
  for (const session of [...sessions.values()]) attempt(()=>session.destroy());
  for (const dispose of [...detached.values()]) attempt(dispose);
  for (const release of [...windows.values()]) attempt(release);
  for (const reader of getReaderInstances()) attempt(()=>{
    const doc=getReaderOuterDocument(reader);
    doc?.querySelectorAll(".zvb-collect").forEach(el=>el.remove());
  });
  nativeSection?.dispose();
  nativeSection=undefined;
  if (store2) {
    let last;
    do { last=store2.queue; await last; } while(last!==store2.queue);
  }
}
return {start,stop,attach:win=>attempt(()=>attach(win)),detach:win=>windows.get(win)?.()};


