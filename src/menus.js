// Return an idempotent closer. A native dismissal and a command may both fire.
function openVocabularyContextMenu(doc,anchor,commands,point,onClose){
  if(!doc.createXULElement)return;
  let popup,finished=false,cleanup;
  function finish(hide){
    if(finished)return;
    finished=true;
    if(cleanup!==undefined)clearTimeout(cleanup);
    try {if(hide)popup?.hidePopup?.();}catch{}
    popup?.remove();
    onClose?.();
  }
  try{
    popup=doc.createXULElement("menupopup");
    if(!popup.openPopup || !popup.openPopupAtScreen || !popup.hidePopup)return;
    popup.classList.add("zvb-notebook-context-menu");
    // XUL can hide the popup before it dispatches the selected item's command.
    // Leave the item attached for that dispatch, but still clean up on Escape.
    popup.addEventListener("popuphidden",e=>{
      if(e.target!==popup||finished||cleanup!==undefined)return;
      cleanup=setTimeout(()=>finish(false),0);
    });
    for(const cmd of commands){
      const node=doc.createXULElement(cmd?"menuitem":"menuseparator");
      popup.append(node);
      if(!cmd)continue;
      node.setAttribute("closemenu","none"); // Close explicitly in the command handler.
      node.setAttribute("label",cmd.label);
      node.setAttribute("data-action",cmd.id);
      if(cmd.disabled)node.setAttribute("disabled","true");
      else node.addEventListener("command",event=>{
        if(finished)return;
        event.stopPropagation();
        finish(true);
        cmd.run();
      });
    }
    (doc.querySelector("popupset")??doc.documentElement).append(popup);
    if(point?.x||point?.y)popup.openPopupAtScreen(point.x,point.y,true);
    else popup.openPopup(anchor,"after_start",0,0,true,false);
    return ()=>finish(true);
  }catch{finish(true);}
}
function wbHtmlMenu(book,anchor,commands,onClose,point,models=false){
  const doc=book.doc;
  const menu=book.region("zvb-detail-menu","menu",vt("word-actions"));
  const allowed=[];
  let closed=false;
  function outside(e){if(!menu.contains(e.target)&&!anchor.contains(e.target))close();}
  function close(){
    if(closed)return;
    closed=true;
    doc.removeEventListener("pointerdown",outside,true);
    doc.removeEventListener("focusin",outside);
    doc.defaultView.removeEventListener("blur",close);
    menu.remove();
    onClose();
  }
  const symbols={"edit-meaning":"edit","export-anki":"download",delete:"trash",copy:"copy"};
  for(const command of commands){
    if(!command){
      const sep=book.wbNode("div","zvb-menu-divider");
      sep.setAttribute("role","separator");
      menu.append(sep);
      continue;
    }
    const button=book.button(models?"forms":command.id,models?null:symbols[command.id],event=>{
      event.stopPropagation();
      if(closed||command.disabled)return;
      close();
      anchor.focus({preventScroll:true});
      command.run();
    },true);
    if(models){
      button.textContent=command.label;
      book.label(button,command.label);
      Object.assign(button.style,{whiteSpace:"normal",overflowWrap:"anywhere",textAlign:"start"});
    }
    button.disabled=!!command.disabled;
    button.setAttribute("role","menuitem");
    if(!button.disabled)allowed.push(button);
    menu.append(button);
  }
  menu.addEventListener("keydown",e=>{
    const idx=wbMenuIndex(e.key,allowed.length,allowed.indexOf(doc.activeElement));
    if(idx===undefined&&e.key!=="Escape")return;
    e.preventDefault();e.stopPropagation();
    if(e.key==="Escape"){close();anchor.focus();}
    else allowed[idx].focus();
  });
  // Render outside the scrollable list and its row buttons.
  const root=book.root;
  const bounds=root.getBoundingClientRect(),target=anchor.getBoundingClientRect();
  Object.assign(menu.style,{top:"0px",left:"0px",right:"auto",maxWidth:"calc(100% - 8px)",maxHeight:"calc(100% - 8px)"});
  if(models)Object.assign(menu.style,{width:"300px",overflowY:"auto"});
  root.append(menu);
  const {width,height}=menu.getBoundingClientRect();
  const x=point?.x??target.right-width,y=point?.y??target.bottom+4;
  const top=y+height>bounds.bottom-4?(point?.y??target.top)-height-4:y;
  menu.style.left=Math.max(4,Math.min(x-bounds.left,bounds.width-width-4))+"px";
  menu.style.top=Math.max(4,Math.min(top-bounds.top,bounds.height-height-4))+"px";
  doc.defaultView.addEventListener("blur",close);
  doc.addEventListener("pointerdown",outside,true);
  doc.addEventListener("focusin",outside);
  allowed[0]?.focus({preventScroll:true});
  return close;
}
const wbMenuMethods={
  openWordMenu(item,anchor,point,detail=false){
    if(!this.alive||!anchor.isConnected)return false;
    this.closeContextMenu?.();
    this.closeScope();this.closeSettings();
    anchor.focus({preventScroll:true});
    const locked=Boolean(this.busy||this.store.error);
    const action=(id,run,disabled=false)=>({id,label:vt(id),run,disabled});
    const copy=action("copy",()=>this.copyEntry(item));
    const remove=action("delete",()=>this.deleteEntry(item.id),locked);
    const commands=detail?[
      action("edit-meaning",()=>this.editMeaning(item),locked),copy,
      action("export-anki",()=>this.wbExport(new Set([item.id])),locked),null,remove
    ]:[
      copy,null,
      action(item.mastered?"relearn":"master",()=>this.run(()=>this.setMastered(item.id,!item.mastered)),locked),null,
      action("batch",()=>{
        this.batch??=new Set();
        this.batch.add(item.id);
        this.render();
      },locked),null,remove
    ];
    const reset=()=>{
      anchor.setAttribute("aria-expanded","false");
      this.closeContextMenu=undefined;
    };
    this.closeContextMenu=wbHtmlMenu(this,anchor,commands,reset,point);
    anchor.setAttribute("aria-expanded",String(!!this.closeContextMenu));
    return Boolean(this.closeContextMenu);
  },
  editMeaning({id}){
    this.editingId=id;
    const request={id};
    this.pendingMeaningFocus=request;
    try{
      this.render();
      request.input?.focus();
    }
    finally{this.pendingMeaningFocus=undefined;}
  },
  copyEntry(item){
    const definition=this.meaning(item)??"";
    const text=String(item.word??"")+"\n"+definition;
    this.actions.copy(text);
    this.notice=vt("copied");
    this.renderStatus();
  },
  deleteEntry(id){
    return this.run(async()=>{
      await this.wbFlushFields(id);
      const removed=await removeVocabularyEntries(this.store,new Set([id]),true);
      this.removed=removed[0];
      if(this.selected===id)this.selected=undefined;
      if(this.editingId===id)this.editingId=undefined;
      this.drafts.delete(id);
      for(const bucket of Object.values(this.supplementEditors)){
        this.clearSupplementTimer(id,bucket);
        bucket.errors.delete(id);
        bucket.drafts.delete(id);
      }
    },"deleted");
  }
};
