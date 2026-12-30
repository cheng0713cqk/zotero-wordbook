const wbPanelSettings={
  renderSettings(){
    if(!this.settings.parentNode)return;
    this.settings.replaceChildren();
    this.exportScope=getPref("exportScope");
    const group=name=>{
      const node=this.wbNode("div","zvb-settings-group");
      node.append(this.wbNode("span","zvb-settings-group-label",name));
      this.settings.append(node);
      return node;
    };
    const row=(where,label)=>{
      const node=this.wbNode("label","zvb-setting");
      node.append(this.wbNode("span","",label));
      where.append(node);
      return node;
    };
    const toggle=(parent,key)=>{
      const label=row(parent,vt(key));
      const check=this.wbNode("input");
      check.type="checkbox";
      check.dataset.setting=key;
      check.checked=this.actions.setting(key);
      if(key==="autoCollect"&&!Zotero.PDFTranslate?.api?.translate){
        check.disabled=true;
        label.title=tr("查词需要启用 Translate for Zotero。手动收藏可独立使用。","Enable Translate for Zotero for lookup. Manual saving works independently.");
      }
      check.addEventListener("change",()=>this.actions.setSetting(key,check.checked));
      label.append(check);
    };
    const tools=parent=>{
      const line=this.wbNode("div","zvb-actions");
      parent.append(line);
      return line;
    };
    const general=group(tr("基础设置","Basic settings"));
    const key=this.wbNode("input");
    Object.assign(key.style,{height:"26px",width:"130px",textAlign:"center",padding:"2px 4px"});
    key.title=tr("按下新的组合键，退格键清除，Delete 恢复默认。","Press a shortcut. Backspace clears it, Delete restores the default.");
    bindWordbookShortcut(key,"shortcut");
    row(general,tr("收藏快捷键","Save shortcut")).append(key);
    toggle(general,"markWords");
    toggle(general,"autoCollect");
    const basis=selectWB(row(general,highlightBasisLabel),highlightBasisOptions,String(getPref("tagMode")),x=>setPref("tagMode",x==="true"));
    basis.dataset.setting="tagMode";
    if(this.store===store2)btnWB(tools(general),tr("管理标签","Manage tags"),()=>{
      this.closeSettings();
      manageTags(this.doc,null,this);
    });
    const review=group(tr("复习","Review"));
    toggle(review,"hideMeaning");
    const restart=this.button("review-new","review",()=>this.startReview(undefined,true),true);
    const label=tr("重新开始本轮复习","Restart this review");
    restart.disabled=!this.entries().some(row=>!row.mastered);
    restart.querySelector("span").textContent=label;
    restart.setAttribute("aria-label",label);
    tools(review).append(restart);
    const output=group(tr("导出","Export"));
    const line=this.wbNode("div","zvb-export-scope");
    const title=this.wbNode("span","",vt("export-scope"));
    title.id="wb-scope-"+(++supplementSequence);
    const bar=this.wbNode("div","zvb-segmented");
    bar.setAttribute("aria-labelledby",title.id);
    bar.setAttribute("role","radiogroup");
    const sync=()=>{
      for(const opt of bar.children){
        const active=opt.dataset.scope===this.exportScope;
        opt.tabIndex=active?0:-1;
        opt.setAttribute("aria-checked",String(active));
      }
    };
    for(const value of ["filtered","all"]){
      const option=this.button("export-"+value,null,()=>{
        this.exportScope=value;
        setPref("exportScope",value);
        sync();
        this.renderStatus();
      },true);
      option.dataset.scope=value;
      option.setAttribute("role","radio");
      option.removeAttribute("title");
      option.addEventListener("keydown",e=>{
        if(!/^Arrow(Up|Down|Left|Right)$/.test(e.key))return;
        e.preventDefault();e.stopPropagation();
        const other=bar.children[Number(value==="filtered")];
        other.click();other.focus();
      });
      bar.append(option);
    }
    sync();
    line.append(title,bar);
    const count=this.wbNode("div","zvb-export-count zvb-muted");
    count.setAttribute("aria-live","polite");
    output.append(line,count);
    tools(output).append(this.button("export-anki","download",()=>this.exportAnki(),true));
    this.renderStatus();
  },
  wbExport(ids){
    if(!this.alive||this.busy||this.store.error)return;
    const snapshot=this.store.snapshot();
    if(ids)snapshot.entries=snapshot.entries.filter(item=>ids.has(item.id));
    if(snapshot.entries.length)return this.run(()=>this.actions.exportAnki(snapshot),"exported-anki");
  },
  exportAnki(){
    const ids=this.exportScope==="filtered"?new Set(this.entries().map(row=>row.id)):null;
    this.closeSettings();
    this.settingsButton.focus({preventScroll:true});
    return this.wbExport(ids);
  },
  renderStatus(){
    const error=this.store.error;
    const preview=this.settings.querySelector(".zvb-export-count");
    if(preview){
      const count=this.exportScope==="all"?this.data.entries.length:this.entries().length;
      preview.textContent=vt("export-"+this.exportScope)+" · "+count+" "+vt("cards");
      const button=this.settings.querySelector('[data-action="export-anki"]');
      if(button)button.disabled=!!(this.busy||error||!count);
    }
    this.root.setAttribute("aria-busy",String(this.busy));
    const bar=this.status;
    bar.replaceChildren();
    if(this.busy){
      const loading=this.wbNode("span","zvb-dots");
      loading.setAttribute("aria-label",vt("saving"));
      loading.append(...Array.from({length:3},()=>this.wbNode("i")));
      bar.append(loading);
    }else if(error){
      const retry=()=>this.run(async()=>{
        await this.store.retry();
        for(const state of [...this.pendingReviews.values()])await this.saveReview(state);
      },"loaded");
      bar.append(this.wbNode("span","zvb-error",vt("storage-error")),this.button("retry","retry",retry,true));
    }else if(this.notice)bar.append(this.wbNode("span","",this.notice));
    if(!this.busy&&this.removed){
      const id=this.removed;
      bar.append(this.button("undo","undo",()=>this.run(async()=>{
        const success=await undoTrash(this.doc,this.store,[id]);
        this.removed=undefined;
        return success;
      },"restored"),true));
    }
    bar.hidden=!bar.childNodes.length;
  }
};
