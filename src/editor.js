function vocabularyMeaningInput(host){
  return host.matches("textarea.zvb-meaning")?host:host.querySelector("textarea.zvb-meaning");
}
function wbMeaningField(doc,value){
  const control=createHTMLElement(doc,"textarea");
  control.className="zvb-meaning";
  control.maxLength=100000;
  control.value=value??"";
  control.setAttribute("aria-label",vt("meaning"));
  control.setAttribute("placeholder",vt("meaning-placeholder"));
  return control;
}
function wbSizeMeaningField(field,win){
  const fit=()=>{
    if(!field.isConnected)return;
    const scroll=field.scrollTop;
    field.style.height="auto";
    const height=field.scrollHeight+field.offsetHeight-field.clientHeight;
    field.style.height=Math.min(300,Math.max(120,height))+"px";
    field.scrollTop=scroll;
  };
  field.addEventListener("input",fit);
  fit();
  if(!win?.ResizeObserver)return;
  let width=field.offsetWidth;
  const observer=new win.ResizeObserver(()=>{
    if(width===field.offsetWidth)return;
    width=field.offsetWidth;
    fit();
  });
  observer.observe(field);
  return observer;
}
function wbPreviewOffset(doc,preview,event,text){
  const point=doc.caretPositionFromPoint?.(event.clientX,event.clientY);
  const range=point?null:doc.caretRangeFromPoint?.(event.clientX,event.clientY);
  const node=point?.offsetNode??range?.startContainer;
  if(node?.nodeType!==3 || !preview.contains(node))return 0;
  const start=text.indexOf(node.data);
  return start<0?0:start+(point?.offset??range.startOffset);
}
const wbEditorMethods={
  renderSupplement(entry,reading){
    const section=this.wbNode("section","zvb-supplement");
    const header=this.wbNode("div","zvb-supplement-head");
    const tabs=this.wbNode("div","zvb-tabs"),actions=this.wbNode("div","zvb-supplement-actions");
    const panel=this.wbNode("div","zvb-tab-content");
    const prefix="wb-info-"+(++supplementSequence);
    panel.id=prefix+"-panel";
    panel.setAttribute("role","tabpanel");
    tabs.setAttribute("role","tablist");
    tabs.setAttribute("aria-label",vt("word-information"));
    header.append(tabs,actions);
    section.append(header,panel);
    this.body.append(section);
    const activate=name=>{
      this.supplementUI?.dispose();
      this.detailTab=name;
      const forms=name==="forms";
      tabs.style.setProperty("--zvb-tab-index",forms?"0":"1");
      for(const option of tabs.children){
        const enabled=option.dataset.tab===name;
        option.tabIndex=enabled?0:-1;
        option.setAttribute("aria-selected",String(enabled));
      }
      panel.setAttribute("aria-labelledby",prefix+"-"+name);
      panel.setAttribute("aria-label",vt(name));
      panel.replaceChildren();
      actions.replaceChildren();
      const item=this.data.entries.find(row=>row.id===entry.id)??entry;
      if(forms){
        const beforeSave=()=>this.wbFlushFields(item.id);
        const readingFor=row=>vocabularyEntryReading(row,this.meaning(row));
        addVocabularyBaseFormControls(panel,this.store,item,readingFor,{
          beforeSave,renameHost:actions,itemID:this.actions.reader?.()?.itemID,
          afterSave:newId=>{if(this.alive && !this.review && (!this.selected||this.selected===item.id))this.show(newId);}
        });
        addAIFormsButton(actions,this.store,item,readingFor,beforeSave,this);
      }
      this.wbOpenField(item,panel,forms?"forms":"note",reading.forms);
    };
    for(const name of ["forms","notes"]){
      const tab=this.button(name,null,()=>{if(this.detailTab!==name)activate(name);},true);
      tab.id=prefix+"-"+name;
      tab.dataset.tab=name;
      tab.setAttribute("role","tab");
      tab.setAttribute("aria-controls",panel.id);
      tab.addEventListener("keydown",event=>{
        if(!["Home","End","ArrowLeft","ArrowRight"].includes(event.key))return;
        event.stopPropagation();
        event.preventDefault();
        const last=event.key==="End"||(event.key!=="Home"&&name==="forms");
        const target=tabs.children[Number(last)];
        target.click();
        target.focus();
      });
      tabs.append(tab);
    }
    activate(this.detailTab);
  },
  wbOpenField(item,panel,field,fallback){
    const id=item.id,doc=this.doc,win=doc.defaultView;
    const preview=this.wbNode("div","zvb-supplement-preview");
    const input=this.wbNode("textarea","zvb-note");
    const meta=this.wbNode("div","zvb-note-meta");
    const status=this.wbNode("span","zvb-note-status");
    const commit=()=>this.saveSupplement(id,field);
    const retry=this.button("retry-note","retry",commit,true);
    status.setAttribute("role","status");
    meta.append(status,retry);
    preview.tabIndex=0;
    preview.dataset.placeholder=vt(field+"-placeholder");
    preview.setAttribute("role","button");
    preview.setAttribute("aria-label",vt("edit-"+field));
    Object.assign(input.dataset,{field,entryId:id});
    input.setAttribute("aria-label",vt(field==="note"?"notes":"forms"));
    Object.assign(input,{rows:3,hidden:true,placeholder:preview.dataset.placeholder});
    if(field==="note")input.maxLength=100000;
    panel.append(preview,input,meta);
    let width,closed=false;
    const refresh=()=>{
      preview.dataset.empty=String(!input.value.trim());
      renderDictionaryMarkdown(preview,input.value);
    };
    const fit=follow=>{
      if(closed||input.hidden||!input.clientWidth)return;
      const top=this.body.scrollTop;
      width=input.clientWidth;
      input.style.height="0px";
      input.style.height=(input.scrollHeight+input.offsetHeight-input.clientHeight)+"px";
      input.scrollTop=0;
      this.body.scrollTop=top;
      if(follow && doc.activeElement===input && input.selectionEnd===input.value.length){
        const extra=input.getBoundingClientRect().bottom-this.body.getBoundingClientRect().bottom+8;
        if(extra>0)this.body.scrollTop+=Math.ceil(extra);
      }
    };
    const observer=win?.ResizeObserver && new win.ResizeObserver(()=>{
      if(width!==input.clientWidth)fit(false);
    });
    const edit=(start=0,end=start)=>{
      if(closed)return;
      preview.hidden=true;
      input.hidden=false;
      fit(false);
      observer?.observe(input);
      input.focus({preventScroll:true});
      input.setSelectionRange(start,end);
      this.renderSupplementStatus(id,field);
    };
    preview.addEventListener("click",event=>{
      const selected=win?.getSelection?.();
      if(selected&&!selected.isCollapsed&&preview.contains(selected.anchorNode))return;
      edit(wbPreviewOffset(doc,preview,event,input.value));
    });
    preview.addEventListener("keydown",e=>{
      if(e.key!==" "&&e.key!=="Enter")return;
      e.preventDefault();e.stopPropagation();edit();
    });
    input.addEventListener("input",()=>{
      if(closed)return;
      fit(true);
      this.wbChanged(id,field,input.value);
    });
    input.addEventListener("change",commit);
    input.addEventListener("blur",()=>{
      if(closed)return;
      const y=this.body.scrollTop;
      observer?.disconnect();
      input.hidden=true;
      refresh();
      preview.hidden=false;
      commit();
      this.renderSupplementStatus(id,field);
      this.body.scrollTop=y;
    });
    const state=this.supplementEditors[field];
    const ui={field,id,edit,input,status,retry,meta,
      setValue(value){
        input.value=value;
        if(input.hidden)refresh();else fit(false);
      },
      dispose:()=>{
        if(closed)return;
        closed=true;
        observer?.disconnect();
        if(this.supplementUI===ui)this.supplementUI=undefined;
        if(state.timers.has(id))commit();
      }
    };
    this.supplementUI=ui;
    ui.setValue(state.drafts.get(id)??this.supplementValue(item,field,fallback));
    this.renderSupplementStatus(id,field);
  },
  renderMeaningEditor(item){
    const id=item.id;
    const wrap=this.wbNode("div","zvb-edit"),label=this.wbNode("label","zvb-edit-label");
    const opening=this.pendingMeaningFocus?.id===id;
    const initial=this.drafts.get(id)??this.meaning(item);
    if(opening)this.drafts.set(id,initial);
    const field=wbMeaningField(this.doc,initial);
    const remember=()=>{
      const area=vocabularyMeaningInput(field);
      if(area && field.isConnected && this.editingId===id)this.drafts.set(id,area.value);
    };
    for(const type of ["input","change","blur"])field.addEventListener(type,remember);
    const done=()=>{
      this.drafts.delete(id);
      if(this.editingId===id)this.editingId=undefined;
    };
    const cancel=()=>{
      done();
      this.render();
      this.body.querySelector('[data-action="word-actions"]')?.focus();
    };
    const save=()=>{
      const area=vocabularyMeaningInput(field);
      if(!area)return;
      const value=area.value;
      this.drafts.set(id,value);
      return this.run(async()=>{
        await saveVocabularyField(this.store,id,"meaning",value,{required:true});
        if(this.drafts.get(id)===value)done();
      });
    };
    label.append(this.wbNode("span","",vt("meaning")),field);
    const buttons=this.wbNode("div","zvb-edit-actions");
    buttons.append(this.button("cancel-edit","close",cancel,true),this.button("save-meaning","check",save,true));
    wrap.append(label,buttons);
    this.body.append(wrap);
    this.meaningObserver=wbSizeMeaningField(field,this.doc.defaultView);
    const input=vocabularyMeaningInput(field);
    if(opening)this.pendingMeaningFocus.input=input;
  },
  setMastered(id,value){return setVocabularyMastered(this.store,new Set([id]),value);}
};
