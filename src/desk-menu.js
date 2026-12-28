function context(event,item){
  menu?.remove();
  const selected=new Set(chosen);
  const popup=n(root,"div");
  menu=popup;
  popup.setAttribute("role","menu");
  Object.assign(popup.style,{position:"fixed",zIndex:"30",background:"Canvas",color:"CanvasText",
    border:"1px solid var(--line)",padding:"6px",boxShadow:"0 6px 25px #0003",borderRadius:"8px",
    maxHeight:"80vh",overflow:"auto",maxWidth:"320px"});
  const command=(name,fn,parent=popup)=>{
    const node=b(parent,name,()=>{popup.remove();return fn();});
    node.className="nav";
    node.setAttribute("role","menuitem");
  };
  if(selected.size===1){
    const reveal=field=>{
      prefs.hideR=false;
      layout();
      drawDetail();
      if(!field)return;
      const box=detail.querySelector('[data-edit="'+field+'"]');
      const section=box?.closest("details");
      if(section)section.open=true;
      box?.click();
    };
    command("查看详情",()=>reveal());
    command("播放发音",()=>play(item));
    command("复制单词",()=>actions.copy(item.word));
    command("复制释义",()=>actions.copy(item.meaning));
    for(const [field,title] of [["meaning","释义"],["forms","词形"],["note","笔记"]])
      command("编辑"+title,()=>reveal(field));
    const links=n(popup,"details");
    n(links,"summary","回到原文");
    for(const ref of item.sources)command([ref.title,ref.pageLabel||"快照"].join(" · "),()=>actions.open(ref),links);
  }
  command("标签操作…",()=>batch(layer(doc,"管理所选词条").body,selected));
  command("标为已掌握",()=>mastery(selected,true));
  command("标为学习中",()=>mastery(selected,false));
  command("导出 Anki",()=>exportSelection(rows,selected));
  command("删除单词",()=>remove(selected));
  const clamp=(coordinate,max)=>Math.max(0,Math.min(coordinate,max))+"px";
  popup.style.left=clamp(event.clientX,w.innerWidth-popup.offsetWidth);
  popup.style.top=clamp(event.clientY,w.innerHeight-popup.offsetHeight);
}
