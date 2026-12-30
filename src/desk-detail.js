  function drawDetail(){
    if(edit)return;
    detail.ondragover=detail.ondragleave=null;
    const pos=detail.scrollTop;detail.replaceChildren();
    if(chosen.size>1)return batch(detail,new Set(chosen));
    const x=data.entries.find(a=>chosen.has(a.id));
    if(!x){n(detail,"small","选择词条查看详情");return;}
    const top=line(detail);top.className="desk-detail-top";n(top,"strong",x.word);
    addAudioButton(top,x,true);
    top.append(wordStateToggle(doc,x,mastered=>mastery(new Set([x.id]),mastered).catch(report)));
    const c=info(x);if(c.metadata)n(detail,"small",c.metadata);
    editor(detail,x,"meaning","释义");
    tagBar(detail,()=>data.entries.find(a=>a.id===x.id),adapter);
    for(const title of prefs.order){
      const section=fold(detail,title,title,title!=="词条信息");section.className="desk-section";
      const h=section.firstChild;h.draggable=true;h.title="拖动调整顺序";
      h.ondragstart=e=>{drag={title};e.dataTransfer.setData("text/plain",title);};
      h.ondragover=e=>e.preventDefault();
      h.ondrop=e=>{e.preventDefault();if(drag?.title){prefs.order=reorderWB(prefs.order,prefs.order.indexOf(drag.title),prefs.order.indexOf(title));save();drawDetail();}};
      if(title==="词形"){
        const tools=line(section);
        addVocabularyBaseFormControls(section,store,x,info,{renameHost:tools,beforeSave:()=>wbDeskBeforeSave(x.id),afterSave:next=>{
          if(!closed&&mode!==baseQueue)select(next);
        }});
        addAIFormsButton(tools,store,x,info,()=>wbDeskBeforeSave(x.id,false));
      }
      if(title==="词形"||title==="笔记")editor(section,x,title==="词形"?"forms":"note",title);
      if(title==="关联词")renderVocabularyRelations(section,data,store,x,info,select,popup=>{menu?.remove();menu=popup;},()=>drag,()=>{if(!closed)return wbDeskBeforeSave(x.id,false);});
      if(title==="论文中的用法"){
        h.textContent+=" · "+x.sources.length;
        b(h,"全库查找",()=>showPaperSearch(x.word));
        for(const s of x.sources){
          const card=n(section,"div");card.className="desk-source";
          const sentence=n(card,"p");
          appendWordbookSentence(sentence,s.sentence,x.word);
          b(card,s.title+" · "+(s.pageLabel||"快照")+" ↗",()=>actions.open(s));
        }
      }
      if(title==="词条信息")n(section,"div","收藏于 "+date(x.createdAt)+" · 修改于 "+date(x.updatedAt)+" · "+new Set(x.sources.map(key)).size+" 篇文献 · "+x.sources.length+" 处");
    }
    detail.scrollTop=pos;
  }
  doc.addEventListener("dragend",()=>{drag?.clearDrop?.();drag=null;});
  doc.addEventListener("pointerdown",e=>{
    if(!menu?.contains(e.target))menu?.remove();
  },true);
  doc.addEventListener("keydown",e=>{
    if(highlightHotkey(e,doc)||paperHotkey(e,doc,select))return;
    if(doc.querySelector(".zvb-layer")||e.target.closest?.("input,textarea,select,[contenteditable=true]"))return;
    if(["ArrowDown","ArrowUp"].includes(e.key)&&rows.length){
      e.preventDefault();
      const i=rows.findIndex(x=>chosen.has(x.id)),next=Math.max(0,Math.min(rows.length-1,i+(e.key==="ArrowUp"?-1:1)));
      if(next>=limit){limit=next+100;drawRows();}
      clickRow(e,rows[next]);list.querySelectorAll(".row")[next]?.scrollIntoView({block:"nearest"});
    }
    if(e.key==="Escape"){if(menu?.isConnected)menu.remove();else{chosen.clear();highlight();drawDetail();}}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"){e.preventDefault();chosen=new Set(rows.map(e=>e.id));highlight();drawDetail();}
  });
  const unsubscribe=store.subscribe(()=>{data=catalog();render();});
  const unsubscribePrefs=observeWordbookPrefs(["deskLayout","deskSort","deskDesc","paperSort","paperDesc"],key=>{
    if(closed||writingLayout)return;
    if(key==="deskLayout"){
      finishColumnResize?.();
      prefs=readDeskLayout();
      deskReaderSelection=undefined;
      layout();
    }else{
      if(key==="deskSort")sort=getPref(key);
      if(key==="deskDesc")desc=getPref(key);
      if(key==="paperSort")paperSort=getPref(key);
      if(key==="paperDesc")paperDesc=getPref(key);
    }
    render();
  });
  render();
  if(id)list.querySelector(".active")?.scrollIntoView({block:"nearest"});
  return {
    select,
    review:showReview,
    isFollowing(){return !closed&&!!prefs.follow;},
    follow(next){
      if(!this.isFollowing()||edit||doc.querySelector(".zvb-layer")||!next)return;
      if(chosen.size===1&&chosen.has(next)&&!prefs.hideR)return;
      select(next);
    },
    destroy(){closed=true;closeReviewMenu?.();finishColumnResize?.();deskReaderSelection=undefined;flush();audio?.destroy();unsubscribePrefs();unsubscribe();}
  };
}


