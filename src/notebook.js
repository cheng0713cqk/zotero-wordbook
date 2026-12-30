const vt=getString;
function createHTMLElement(doc,tag){return doc.createElementNS("http://www.w3.org/1999/xhtml",tag);}
function el(doc,tag,css="",text){
  const node=createHTMLElement(doc,tag);
  node.className=css;
  if(text!==undefined)node.textContent=text;
  return node;
}
const openNotebookViews=new Set();
let supplementSequence=0;
class VocabularyNotebook {
  alive=true;
  busy=false;
  notice="";
  listLimit=100;
  listScroll=0;
  detailTab="forms";
  contextGroups=new Map();
  expandedDefinitions=new Map();
  expandedSenses=new Map();
  pendingReviews=new Map();
  reviewBases=new Map();
  drafts=new Map();
  supplementEditors={forms:wbDraftState(),note:wbDraftState()};
  releases=[];
  constructor(doc,store,actions,options={}){
    const settings=options.showSettings!==false;
    Object.assign(this,{doc,store,actions,data:store.snapshot()});
    this.all=!actions.paper()||getPref("sidebarScope")==="all";
    this.sort=settings?getPref("sidebarSort"):"newest";
    this.filter=settings?getPref("sidebarFilter"):"all";
    this.exportScope=getPref("exportScope");
    this.root=this.wbNode("div","zvb-notebook");
    this.root.setAttribute("aria-label",vt("title"));
    try{
      this.buildHeader(settings);
      this.buildFilters();
      this.body=this.wbNode("div","zvb-body");
      this.body.addEventListener("scroll",()=>this.wbHideDefinition());
      this.status=this.wbNode("div","zvb-status");
      this.status.setAttribute("role","status");
      this.root.append(this.body,this.status);
      this.connect();
      openNotebookViews.add(this);
      this.render();
      store.load().catch(()=>{if(this.alive)this.render();});
    }catch(error){this.destroy();throw error;}
  }
  button(action,glyph,fn,withText=false){
    const button=this.wbNode("button","zvb-button");
    button.dataset.action=action;
    button.type="button";
    const title=Object.hasOwn(reviewShortcutKeys,action)?reviewShortcutLabel(action):vt(action);
    this.label(button,title);
    if(glyph)button.append(icon(this.doc,glyph));
    if(withText)button.append(this.wbNode("span","",title));
    button.addEventListener("click",fn);
    return button;
  }
  label(button,title){
    button.title=title;
    button.setAttribute("aria-label",title);
  }
  region(css,role,label){
    const node=this.wbNode("div",css);
    node.setAttribute("role",role);
    node.setAttribute("aria-label",label);
    return node;
  }
  buildHeader(enabled){
    const header=this.wbNode("header","zvb-header");
    const title=this.wbNode("strong","zvb-title");
    title.append(icon(this.doc,"notebookText"));
    if(!enabled)title.append(this.wbNode("span","",vt("title")));
    this.headerActions=this.wbNode("div","zvb-header-actions");
    if(enabled){
      const find=this.button("search","search",()=>{
        this.closeSettings();
        openPaperDialog(this.doc,id=>this.show(id));
      });
      this.label(find,"文献查词");
      find.append(this.wbNode("span","","文献查词"));
      find.classList.add("zvb-review-trigger","zvb-paper-trigger");
      this.headerActions.append(find);
    }
    const beginReview=()=>this.startReview();
    this.reviewButton=this.button("review","layers",beginReview,true);
    this.reviewButton.classList.add("zvb-review-trigger");
    if(!enabled)this.headerActions.append(this.reviewButton);
    const caption=tr("设置","Settings");
    this.settings=this.region("zvb-settings","region",caption);
    this.settingsButton=this.button("settings","gear",()=>{
      this.closeScope();
      if(!this.settings.hidden)return this.closeSettings();
      this.settings.hidden=false;
      this.settingsButton.setAttribute("aria-expanded","true");
      this.renderSettings();
      this.positionPopup(this.settings,this.settingsButton);
      this.settings.querySelector("input")?.focus({preventScroll:true});
    });
    this.settingsButton.classList.add("zvb-more-trigger");
    this.label(this.settingsButton,caption);
    this.closeSettings();
    header.append(title,this.headerActions);
    this.root.append(this.wbNode("style","",vocabularyCSS),header);
    if(enabled){
      this.headerActions.append(this.settingsButton);
      this.root.append(this.settings);
    }
  }
  resetList(change){
    Object.assign(this,change,{listLimit:100,listScroll:0,selected:undefined,review:undefined});
    this.closeScope();
    this.render();
  }
  buildFilters(){
    const caption=tr("筛选与排序","Filter and sort");
    this.scope=this.region("zvb-scope","menu",caption);
    this.scope.addEventListener("mousedown",event=>{
      if(!event.button){event.preventDefault();event.stopPropagation();}
    });
    this.scopeButton=this.button("scope","sliders",()=>this.scope.hidden?this.openScope():this.closeScope());
    this.scopeButton.classList.add("zvb-filter-trigger");
    this.label(this.scopeButton,caption);
    this.scopeButton.setAttribute("aria-haspopup","menu");
    this.closeScope();
    const group=this.region("zvb-view-group","group",vt("sort"));
    group.append(this.wbNode("span","zvb-menu-label",vt("sort")));
    for(const sort of sidebarSortOptions){
      const option=this.button("sort-"+sort,null,()=>{
        this.resetList({sort});
        this.scopeButton.focus({preventScroll:true});
      },true);
      option.dataset.sort=sort;
      option.tabIndex=-1;
      option.removeAttribute("title");
      option.setAttribute("role","menuitemradio");
      const check=icon(this.doc,"check");
      check.classList.add("zvb-scope-check");
      option.append(check);
      group.append(option);
    }
    this.scope.append(group);
    this.scopeBar=this.region("zvb-segmented zvb-scope-bar","radiogroup",vt("scope"));
    for(const all of [false,true]){
      const option=this.button(all?"all":"current",all?"notebookText":"file",()=>this.resetList({all}),true);
      option.dataset.scope=String(all);
      option.setAttribute("role","radio");
      option.removeAttribute("title");
      option.append(this.wbNode("span","zvb-count"));
      this.scopeBar.append(option);
    }
    this.filterTabs=this.wbNode("div","zvb-filter-tabs");
    this.filterTabRow=this.region("zvb-filter-tab-row","tablist",vt("filter"));
    for(const [filter,zh,en] of [["all","全部","All"],["learning","学习中","Learning"],["mastered","已掌握","Mastered"]]){
      const tab=this.button("filter-"+filter,null,()=>this.resetList({filter}));
      tab.setAttribute("role","tab");
      tab.dataset.filter=filter;
      tab.removeAttribute("title");
      tab.append(this.wbNode("span","",tr(zh,en)),this.wbNode("span","zvb-tab-count","0"));
      this.filterTabRow.append(tab);
    }
    this.tagFilterButton=this.button("tag-filter","tag",()=>openTagFilter(this));
    this.tagFilterButton.classList.add("zvb-tag-filter-trigger");
    this.label(this.tagFilterButton,tr("按标签筛选","Filter by tags"));
    this.tagFilterButton.setAttribute("aria-haspopup","dialog");
    this.filterTabActions=this.wbNode("div","zvb-filter-tab-actions");
    this.filterTabActions.append(this.scopeButton,this.tagFilterButton);
    this.filterTabs.append(this.filterTabRow,this.filterTabActions);
    this.toolsStats=this.wbNode("div","zvb-tools-stats");
    this.toolsRow=this.wbNode("div","zvb-tools-row");
    this.toolsRow.append(this.toolsStats);
    const hint=vt("search");
    this.search=Object.assign(this.wbNode("input","zvb-search"),{type:"search",placeholder:hint});
    this.search.setAttribute("aria-label",hint);
    this.search.addEventListener("input",()=>{
      this.listLimit=100;
      this.body.scrollTop=this.listScroll=0;
      this.render();
    });
    this.searchBox=this.wbNode("label","zvb-searchbox");
    this.searchBox.append(icon(this.doc,"search"),this.search);
    this.searchRow=this.wbNode("div","zvb-search-row");
    this.searchRow.append(this.searchBox);
    this.root.append(this.scope,this.scopeBar,this.toolsRow,this.filterTabs,this.searchRow);
  }
  positionPopup(node,button){
    const frame=this.root.getBoundingClientRect(),rect=button.getBoundingClientRect();
    if(!rect.height||!frame.height)return;
    const right=Math.min(frame.right-rect.right,frame.width-(node.offsetWidth||160)-4);
    node.style.right=Math.max(4,Math.round(right))+"px";
    node.style.top=Math.max(4,Math.round(rect.bottom+6-frame.top))+"px";
  }
  openScope(edge){
    this.closeSettings();
    this.scope.hidden=false;
    this.scopeButton.setAttribute("aria-expanded","true");
    this.positionPopup(this.scope,this.scopeButton);
    const menu=Array.from(this.scope.querySelectorAll("button"));
    const choice=edge==="last"?menu.at(-1):edge==="first"?menu[0]:menu.find(b=>b.dataset.sort===this.sort);
    choice?.focus({preventScroll:true});
  }
  dismiss(panel,trigger){panel.hidden=true;trigger.setAttribute("aria-expanded","false");}
  closeScope(){this.dismiss(this.scope,this.scopeButton);}
  closeSettings(){this.dismiss(this.settings,this.settingsButton);}
  recordUse(event){
    if(!this.alive)return;
    if(event?.currentTarget===this.headerActions && this.root.contains(this.headerActions))return;
    this.actions.onUse?.();
  }
  connect(){
    const on=(node,type,listener,capture=false)=>{
      if(!node)return;
      node.addEventListener(type,listener,capture);
      this.releases.push(()=>node.removeEventListener(type,listener,capture));
    };
    const record=e=>this.recordUse(e);
    for(const node of [this.headerActions,this.root]){
      on(node,"keydown",e=>wbPanelKey(this,e));
      for(const type of ["click","contextmenu","input"])on(node,type,record,true);
    }
    const outside=({target})=>{
      if(!target)return;
      if(!this.settings.hidden && !this.settingsButton.contains(target) && !this.settings.contains(target))this.closeSettings();
      if(!this.scope.hidden && !this.scopeButton.contains(target) && !this.scope.contains(target))this.closeScope();
    };
    on(this.doc,"pointerdown",outside,true);
    on(this.doc,"focusin",outside);
    on(this.doc.defaultView,"blur",()=>this.closeSettings());
    this.releases.push(observeWordbookPrefs(["underlineOffset","underlineHalfPixels","tagMode","vocabulary.markWords",...Object.values(reviewShortcutKeys)],key=>{
      if(key==="underlineOffset"||key==="underlineHalfPixels")return this.syncOffset?.();
      if(key==="vocabulary.markWords"){
        const check=this.settings.querySelector('[data-setting="markWords"]');
        if(check)check.checked=getPref(key);
        return;
      }
      if(key==="tagMode"){
        const select=this.settings.querySelector('[data-setting="tagMode"]');
        if(select)select.value=String(getPref(key));
        return;
      }
      for(const action of Object.keys(reviewShortcutKeys)){
        const button=this.body.querySelector('[data-action="'+action+'"]');
        if(!button)continue;
        this.label(button,reviewShortcutLabel(action));
        button.querySelector("span").textContent=button.title;
      }
    }));
    this.releases.push(this.store.subscribe(()=>this.storeChanged()));
  }
  storeChanged(){
    if(!this.alive)return;
    const previous=this.data;
    this.data=this.store.snapshot();
    const ui=this.supplementUI;
    if(ui && ui.id===this.selected && !this.store.error){
      const key=this.selected;
      const shape=db=>JSON.stringify(db,(name,value)=>{
        if(name==="entries")return value.map(row=>{
          if(row.id!==key)return row;
          const {note,forms,updatedAt,...rest}=row;
          return rest;
        });
        return value;
      });
      const row=this.data.entries.find(item=>item.id===key);
      if(row && shape(previous)===shape(this.data)){
        const value=this.supplementValue(row,ui.field);
        if(!this.supplementEditors[ui.field].drafts.has(key)&&value!==ui.input.value)ui.setValue(value);
        this.renderSupplementStatus(key,ui.field);
        this.renderStatus();
        return;
      }
    }
    this.render();
  }
  updateOperation(active,message=""){
    this.busy=active;
    this.notice=message;
    if(!this.alive)return;
    if(active)this.renderStatus();
    else this.render();
  }
  async run(operation,success="saved"){
    if(this.busy||!this.alive)return;
    this.updateOperation(true);
    let message;
    try{
      const result=await operation();
      message=result===false?"":vt(success);
    }catch{
      message=vt("operation-error");
    }
    this.updateOperation(false,message);
  }
  destroy(){
    if(!this.alive)return;
    this.wbHideDefinition();
    this.relationObserver?.disconnect();
    this.relationDialog?.close();
    openNotebookViews.delete(this);
    this.alive=false;
    for(const off of this.releases.splice(0).reverse())attempt(off);
    this.meaningObserver?.disconnect();
    this.meaningObserver=undefined;
    this.supplementUI?.dispose();
    for(const [field,state] of Object.entries(this.supplementEditors)){
      for(const id of state.drafts.keys())this.saveSupplement(id,field);
    }
    this.closeContextMenu?.();
    this.pronunciation?.destroy();
    this.headerActions?.remove();
    this.root.remove();
  }
}
