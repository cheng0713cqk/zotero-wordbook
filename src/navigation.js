// Keep keyboard focus and editor selection stable across store notifications.
const wbNavigationMethods={
  refresh(){
    if(!this.alive)return;
    this.renderSettings();
    this.render();
  },
  show(id,history=[],editing){
    if(!this.alive)return;
    this.relationHistory=history;
    this.closeScope();
    if(this.root.dataset.view==="list"&&id){
      this.listFocus=id;
      this.listScroll=this.body.scrollTop||0;
    }
    if(id!==this.selected)this.editingId=editing;
    this.review=undefined;
    this.selected=id;
    this.notice="";
    this.render();
    this.recordUse();
  },
  wbRemember(){
    const active=this.doc.activeElement, panel=this.body;
    const within=!!active && panel.contains(active);
    const inEdit=within && panel.querySelector(".zvb-edit")?.contains(active);
    return {
      view:this.root.dataset.view, scroll:panel.scrollTop||0,
      review:this.review && this.root.contains(active),
      field:within && active.matches?.(".zvb-note") ? active.dataset.field : null,
      entry:within ? active.dataset?.entryId : null,
      meaning:within && active===vocabularyMeaningInput(panel),
      caret:within?[active.selectionStart,active.selectionEnd]:[],
      editing:inEdit,action:inEdit?active.dataset?.action:null
    };
  },
  wbRestore(previous){
    const body=this.body, view=this.root.dataset.view;
    const focus=node=>node?.focus({preventScroll:true});
    const returning=view==="list"&&previous.view!=="list";
    body.scrollTop=returning?this.listScroll:(previous.view==="list"&&view!=="list"?0:previous.scroll);
    if(returning && this.listFocus){
      const rows=Array.from(body.querySelectorAll(".zvb-word-row"));
      focus(rows.find(row=>row.dataset.entryId===this.listFocus));
    }
    if(previous.review)focus(this.root);
    if(previous.field && previous.entry===this.selected && this.supplementUI?.field===previous.field){
      this.supplementUI.edit(...previous.caret);
      body.scrollTop=previous.scroll;
    }
    if(previous.meaning){
      const target=vocabularyMeaningInput(body);
      focus(target);
      target?.setSelectionRange(...previous.caret);
    }
    if(previous.editing && !this.review){
      const action=previous.action==="save-meaning"?"save-meaning":"cancel-edit";
      const target=previous.action&&body.querySelector('[data-action="'+action+'"]');
      if(target)focus(target);
      else if(!body.querySelector(".zvb-meaning"))focus(body.querySelector('[data-action="word-actions"]'));
    }
  },
  wbCounts(){
    const set=(node,key,value)=>node.setAttribute("aria-"+key,String(value));
    const all=this.data.entries, paper=this.actions.paper();
    const resume=this.savedReview();
    const caption=resume ? vt("review-resume")+" "+resume.index+"/"+resume.ids.length :
      vt("review-short")+" "+this.entries().filter(item=>!item.mastered).length;
    this.reviewButton.querySelector("span").textContent=caption;
    this.reviewButton.title=caption;
    this.reviewButton.hidden=!!this.review;
    set(this.reviewButton,"label",caption);
    for(const node of this.scopeBar.querySelectorAll("button[data-scope]")){
      const whole=node.dataset.scope==="true";
      const count=whole?all.length:paper?filterVocabulary(all,"",paper).length:0;
      node.querySelector(".zvb-count").textContent=String(count);
      set(node,"checked",whole===this.all);
      set(node,"label",vt(whole?"all":"current")+" "+count);
      if(!whole)node.firstElementChild?.replaceWith(this.itemIcon(paper));
    }
    const base=this.all||paper?filterVocabulary(all,this.search.value,this.all?null:paper):[];
    const filtered=tagFiltered(this,base);
    const mastered=filtered.reduce((n,item)=>n+Number(item.mastered),0);
    for(const node of this.filterTabRow.querySelectorAll("[data-filter]")){
      const key=node.dataset.filter;
      const count=key==="all"?filtered.length:key==="mastered"?mastered:filtered.length-mastered;
      node.querySelector(".zvb-tab-count").textContent=String(count);
      set(node,"selected",key===this.filter);
      set(node,"label",node.firstElementChild.textContent+" "+count);
    }
    for(const opt of this.scope.querySelectorAll("[data-sort]"))set(opt,"checked",opt.dataset.sort===this.sort);
    this.tagFilterButton.dataset.filtered=String(Boolean(this.tagFilter));
    this.scopeButton.dataset.filtered=String(this.sort!=="newest");
    this.scopeButton.title=[tr("筛选与排序","Filter and sort"),vt("filter-"+this.filter),vt("sort-"+this.sort)].join(" · ");
    set(this.scopeButton,"label",this.scopeButton.title);
  },
  render(){
    if(!this.alive)return;
    this.wbHideDefinition();
    this.relationObserver?.disconnect();
    this.relationObserver=undefined;
    this.closeContextMenu?.();
    this.closeContextMenu=undefined;
    const previous=this.wbRemember();
    this.meaningObserver?.disconnect();
    this.meaningObserver=undefined;
    this.supplementUI?.dispose();
    this.wbCounts();
    const key=this.review?this.review.ids[this.review.index]:this.selected;
    const current=key?this.data.entries.find(item=>item.id===key):undefined;
    if(this.pronunciation && this.pronunciationId!==current?.id){
      this.pronunciation.destroy();
      this.pronunciation=this.pronunciationId=undefined;
    }
    const page=this.review?"review":current?"detail":"list";
    if(page!=="detail")this.relationHistory=[];
    else if(this.relationHistory?.length){
      this.relationHistory=this.relationHistory.filter(old=>this.data.entries.some(row=>row.id===old.id));
    }
    if(this.relationDialog && (page!=="detail"||this.relationDialog.id!==key))this.relationDialog.close();
    if(page==="list")this.selected=undefined;
    for(const tool of [this.scopeBar,this.searchRow,this.filterTabs,this.toolsRow])tool.hidden=page!=="list";
    this.body.replaceChildren();
    if(page==="review")this.renderReview();
    else if(page==="detail")this.renderDetail(current);
    else {
      this.wbList();
      this.toolsRow.hidden=!this.toolsStats.childElementCount;
    }
    this.root.dataset.view=page;
    this.settingsButton.setAttribute("aria-expanded",String(!this.settings.hidden));
    this.renderStatus();
    this.wbRestore(previous);
  }
};
