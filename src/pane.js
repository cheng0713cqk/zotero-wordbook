// Zotero hosts one section registration across all library and reader windows.
const detached=new Map(), wbWindows=new Map();
const paneLocale=config.addonRef+"-mainWindow.ftl";
let nativeSection;
function ensureItemPaneLocalization(win,file) {
  win?.MozXULElement?.insertFTLIfNeeded?.(file);
}
function wbEmbed(body,view) {
  const win=body.ownerDocument.defaultView;
  function findInParent(container,selector){
    const owner=body.closest(container);
    return owner?.querySelector(selector);
  }
  const findHeader=()=>findInParent("item-pane-custom-section",".head");
  const viewport=findInParent("item-details",".zotero-view-item");
  const header=findHeader();
  const initial=body.style.cssText;
  const unbind=[];
  function bind(node,type,handler,capture=false) {
    node.addEventListener(type,handler,capture);
    unbind.push(()=>node.removeEventListener(type,handler,capture));
  }
  const measure=()=>{
    const height=(viewport?.clientHeight || win.innerHeight || 480)-(header?.clientHeight || 32)-8;
    body.style.height=Math.max(height,160)+"px";
  };
  const cleanup=()=>{
    for(const off of unbind.splice(0).reverse()) attempt(off);
    body.style.cssText=initial;
    view.destroy();
    view.root.remove();
  };
  let mounted=false;
  function dock() {
    const head=findHeader();
    if (!head || mounted) return;
    mounted=true;
    const tools=view.headerActions;
    head.insertBefore(tools,head.querySelector(":scope > .twisty"));
    unbind.push(()=>tools.remove());
    view.root.dataset.headerActions="native";
    const stop=e=>e.stopPropagation();
    bind(tools,"mousedown",stop);
    bind(tools,"click",stop);
    bind(tools,"click",()=>{
      const wrapper=body.closest("collapsible-section");
      if (wrapper) wrapper.open=true;
    },true);
    bind(tools,"keydown",e=>{
      if (!(e.metaKey||e.altKey||e.ctrlKey) && /^( |Enter|Arrow(Up|Down|Left|Right))$/.test(e.key)) stop(e);
    });
    const title=head.querySelector(".title-box");
    if (!title) return;
    const label=tr("打开单词本管理窗口","Open Wordbook Manager");
    for (const [key,value] of Object.entries({title:label,role:"button","aria-label":label,tabindex:0})) {
      const previous=title.getAttribute(key);
      title.setAttribute(key,value);
      unbind.push(()=>previous===null ? title.removeAttribute(key) : title.setAttribute(key,previous));
    }
    title.classList.add("zvb-manager-link");
    unbind.push(()=>title.classList.remove("zvb-manager-link"));
    const launch=e=>{
      if (e.type==="keydown" && e.key!=="Enter" && e.key!==" ") return;
      e.preventDefault();stop(e);
      view.settings.hidden=true;
      view.settingsButton.setAttribute("aria-expanded","false");
      openDesk(view.selected);
    };
    bind(title,"mousedown",stop);
    bind(title,"click",launch);
    bind(title,"keydown",launch);
  }
  try {
    Object.assign(body.style,{contain:"inline-size",minWidth:"0",minHeight:"0",maxWidth:"100%",
      width:"100%",boxSizing:"border-box",display:"flex",overflow:"hidden"});
    body.append(view.root);
    view.root.dataset.nativePane="true";
    bind(win,"resize",measure);
    if (win.ResizeObserver) {
      const resize=new win.ResizeObserver(measure);
      unbind.push(()=>resize.disconnect());
      for (const target of [viewport,header]) if (target) resize.observe(target);
    }
    return {view,cleanup,refresh(){dock();measure();view.refresh();}};
  } catch(err) {cleanup();throw err;}
}
// Register each cleanup immediately so a partially initialized pane can be disposed.
function wbWatchSection(notify,release){
  const sources=[
    [Zotero.Notifier,{notify},["tab","item"],"zvb-notebook"],
    ...["markWords","autoCollect","hideMeaning"].map(key=>[
      Zotero.Prefs,[config.prefsPrefix,"vocabulary",key].join("."),notify,true
    ])
  ];
  for(const [service,...args] of sources){
    const id=service.registerObserver(...args);
    release.push(()=>service.unregisterObserver(id));
  }

}
function registerNotebookSection(win,manager,store) {
  const slots=new Map(), release=[];
  let closed=false;
  function drop(body) {
    const old=slots.get(body);
    slots.delete(body);
    old?.mount?.cleanup();
  }
  function resolveReader(body) {
    const info=body.closest("item-details");
    const tab=info?.tabID || info?.dataset.tabId;
    if (tab) return Zotero.Reader.getByTabID(tab);
  }
  function draw(ctx) {
    if(closed) return;
    const {body,doc,item,tabType}=ctx;
    const available=Boolean(item && (tabType==="library" || tabType==="reader"));
    if (!available) return drop(body);
    const reader=tabType==="reader" ? resolveReader(body) : undefined;
    let slot=slots.get(body);
    if (slot && (slot.reader!==reader || slot.id!==reader?.itemID)) {
      drop(body);
      slot=undefined;
    }
    if (!slot) {
      slot={id:reader?.itemID,reader};
      slots.set(body,slot);
    }
    slot.ctx=ctx;
    if (!reader && tabType==="reader") return;
    if (!slot.mount) {
      ensureItemPaneLocalization(doc.defaultView,paneLocale);
      const view=new VocabularyNotebook(doc,store,notebookActions(doc,()=>reader));
      slot.mount=wbEmbed(body,view);
    }
    slot.mount.refresh();
  }
  function refresh() {
    for (const slot of [...slots.values()]) attempt(()=>draw(slot.ctx));
  }
  function dispose() {
    if (closed) return;
    closed=true;
    for(const body of [...slots.keys()]) attempt(()=>drop(body));
    while(release.length)attempt(release.pop());
  }
  try {
    const pane=manager.registerSection({
      pluginID:config.addonID,paneID:"wordbook",
      header:{l10nID:config.addonRef+"-vocabulary-header",icon:wordbookHeaderIcon},
      sidenav:{l10nID:config.addonRef+"-vocabulary-sidenav",icon:wordbookSidenavIcon},
      onInit:draw,onRender:draw,
      onToggle:ctx=>slots.get(ctx.body)?.mount?.refresh(),
      onDestroy:ctx=>drop(ctx.body),
      onItemChange(ctx) {
        if (closed) return;
        ctx.setEnabled(Boolean(ctx.item && ["library","reader"].includes(ctx.tabType)));
        draw(ctx);
      }
    });
    if (!pane) throw Error("Could not attach Wordbook pane");
    release.push(()=>manager.unregisterSection(pane));
    wbWatchSection(()=>{if(!closed)refresh();},release);
    return {
      dispose,
      releaseWindow(owner) {
        for(const node of [...slots.keys()]) if(node.ownerDocument===owner.document) drop(node);
      },
      async open(owner,reader,entry) {
        const nav=owner.document.getElementById(reader?"zotero-context-pane-sidenav":"zotero-view-item-sidenav");
        const host=nav?.container;
        const valid=()=>!closed && wbWindows.has(owner) && nav?.isConnected && nav.container===host;
        if (!host?.scrollToPane || !valid()) return false;
        if (nav._contextNotesPaneVisible || nav._contextNotesPane?.parentElement) nav._contextNotesPaneVisible=false;
        if (host.getPane && !host.getPane(pane)) await host.render?.();
        if (!valid()) return false;
        const element=host.getPane?.(pane);
        if (element?.hidden || (host.getPane && !element)) return false;
        const toggle=element?.querySelector("collapsible-section");
        if (toggle) toggle.open=true;
        await host.scrollToPane(pane,"instant");
        if (!valid()) return false;
        if (nav._collapsed) nav._collapsed=false;
        nav.render?.();
        for (const [node,slot] of [...slots]) {
          if (!host.contains(node)) continue;
          if (!slot.mount) draw(slot.ctx);
          const active=slots.get(node);
          if (active?.mount && active.id===reader?.itemID) {
            active.mount.view.show(entry);
            return true;
          }
        }
        return false;
      }
    };
  } catch(err) {dispose();throw err;}
}
function startVocabularyNotebook(win) {
  const tickets=wbWindows.get(win) || new Set();
  wbWindows.set(win,tickets);
  const ticket=Symbol();
  tickets.add(ticket);
  return ()=>{
    if (!tickets.delete(ticket) || tickets.size) return;
    wbWindows.delete(win);
    nativeSection?.releaseWindow(win);
    if (wbWindows.size===0) {
      nativeSection?.dispose();
      nativeSection=undefined;
    }
  };
}
function openVocabularyNotebookForWindow(win) {
  return openVocabularyNotebook(getWindowReader(win),undefined,win);
}
function closeDetachedVocabulary(key) { detached.get(key)?.(); }
async function openVocabularyNotebook(reader,id,win=reader?._window) {
  if (!running || win?.closed) return;
  const owner=reader || win;
  closeDetachedVocabulary(owner);
  if (wbWindows.has(win)) {
    try {
      ensureItemPaneLocalization(win,paneLocale);
      nativeSection ??= registerNotebookSection(win,Zotero.ItemPaneManager,getVocabularyStore());
      if (await nativeSection.open(win,reader,id)) return;
    } catch(error) {report(error);}
    if (!wbWindows.has(win)) return;
  }
  const doc=reader ? getReaderOuterDocument(reader) : win?.document;
  if (!running || win?.closed || !doc?.documentElement) return;
  closeDetachedVocabulary(owner);
  const view=new VocabularyNotebook(doc,getVocabularyStore(),notebookActions(doc,()=>reader));
  const wrap=createHTMLElement(doc,"aside"), close=createHTMLElement(doc,"button");
  Object.assign(wrap.style,{display:"flex",flexDirection:"column",position:"fixed",top:"40px",right:0,
    bottom:0,width:"min(340px,90vw)",background:"var(--material-sidepane)",zIndex:"100000",
    borderInlineStart:"1px solid var(--color-border)",boxShadow:"-4px 0 20px var(--fill-quarternary)"});
  wrap.setAttribute("aria-label",vt("title"));
  close.title=vt("close");
  close.type="button";
  close.setAttribute("aria-label",close.title);
  Object.assign(close.style,{width:"28px",height:"28px",padding:"6px",alignSelf:"end",
    color:"var(--fill-primary)",border:"0",background:"transparent"});
  close.append(icon(doc,"close"));
  wrap.append(close,view.root);
  function finish(){
    if (detached.get(owner)!==finish) return;
    detached.delete(owner);
    doc.defaultView?.removeEventListener("unload",finish);
    wrap.remove();
    view.destroy();
  }
  detached.set(owner,finish);
  close.onclick=finish;
  doc.defaultView?.addEventListener("unload",finish);
  (doc.body || doc.documentElement).append(wrap);
  view.show(id);
}
