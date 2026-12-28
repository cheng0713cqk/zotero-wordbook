// Return an idempotent closer. A native dismissal and a command may both fire.
function openVocabularyContextMenu(doc,anchor,commands,point,onClose){
  if(!doc.createXULElement)return;
  let popup,finished=false;
  function finish(hide){
    if(finished)return;
    finished=true;
    try {if(hide)popup?.hidePopup?.();}catch{}
    popup?.remove();
    onClose?.();
  }
  try{
    popup=doc.createXULElement("menupopup");
    if(!popup.openPopup || !popup.openPopupAtScreen || !popup.hidePopup)return;
    popup.classList.add("zvb-notebook-context-menu");
    popup.addEventListener("popuphidden",e=>{if(e.target===popup)finish(false);});
    for(const cmd of commands){
      const node=doc.createXULElement(cmd?"menuitem":"menuseparator");
      popup.append(node);
      if(!cmd)continue;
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
function wbHtmlMenu(book,anchor,commands,onClose){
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
    const button=book.button(command.id,symbols[command.id],()=>{
      if(closed||command.disabled)return;
      close();anchor.focus();command.run();
    },true);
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
  anchor.parentElement.append(menu);
  doc.addEventListener("pointerdown",outside,true);
  doc.addEventListener("focusin",outside);
  allowed[0]?.focus();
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
      action("details",()=>this.show(item.id)),copy,null,
      action(item.mastered?"relearn":"master",()=>this.run(()=>this.setMastered(item.id,!item.mastered)),locked),null,remove
    ];
    const reset=()=>{
      anchor.setAttribute("aria-expanded","false");
      this.closeContextMenu=undefined;
    };
    const native=openVocabularyContextMenu(this.doc,anchor,commands,point,reset);
    this.closeContextMenu=native || (detail?wbHtmlMenu(this,anchor,commands,reset):undefined);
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
