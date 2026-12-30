// The relation trail belongs to a single sidebar, independent of its list filters.
async function followSidebarRelation(book,target){
  const from=book.selected, trail=book.relationHistory??[];
  const previous=trail.at(-1);
  const id=target?.id??previous?.id;
  if(!id||book.followingRelation)return;
  book.followingRelation=true;
  try{
    await book.wbFlushFields(from);
    if(!book.alive||book.review||book.selected!==from||!book.data.entries.some(row=>row.id===id))return;
    if(target){
      const word=book.data.entries.find(row=>row.id===from)?.word;
      book.show(id,[...trail,{id:from,word,scroll:book.body.scrollTop,tab:book.detailTab,editing:book.editingId}]);
      book.body.scrollTop=0;
    }else{
      book.detailTab=previous.tab;
      book.show(id,trail.slice(0,-1),previous.editing);
      book.body.scrollTop=previous.scroll;
    }
  }catch(error){
    report(error);
    book.notice=error.message;
    book.renderStatus();
  }finally{book.followingRelation=false;}
}
function rememberRelationDialog(book,id,close){
  book.relationDialog?.close();
  book.relationDialog={id,close};
  close.after=()=>{book.relationDialog=undefined;};
}
function addSidebarRelationButton(book,item,parent,empty){
  const add=btnWB(parent,empty?"＋ 关联词":"",()=>{
    openVocabularyRelationPicker(book.doc,book.store,item,row=>vocabularyEntryReading(row,book.meaning(row)),
      close=>rememberRelationDialog(book,item.id,close));
  });
  book.label(add,"添加关联词");
  if(!empty){
    add.style.cssText="";
    add.className="zvb-button";
    add.append(icon(book.doc,"plus"));
  }
}
function sidebarRelationMenu(book,chip,entry,{link,other},links,event){
  event.preventDefault();
  event.stopPropagation();
  book.hideRelationCard?.();
  book.closeContextMenu?.();
  function edit(noteOnly){
    const {body,close}=layer(book.doc,(noteOnly?"编辑关联说明":"修改关联类型")+" · "+other.word);
    rememberRelationDialog(book,entry.id,close);
    if(noteOnly){
      const input=nodeWB(body,"textarea",null,"width:100%;box-sizing:border-box;font:inherit");
      input.rows=4;
      input.value=link.note||"";
      input.maxLength=10000;
      input.setAttribute("aria-label","关联说明");
      btnWB(lineWB(body),"保存",async()=>{
        await editVocabularyRelation(book.store,link,{note:input.value});
        close();
      });
      input.focus();
    }else{
      const line=lineWB(body);
      for(const [type,name] of Object.entries(vocabularyRelationTypes)){
        const option=btnWB(line,(type===link.type?"✓ ":"")+name,async()=>{
          await editVocabularyRelation(book.store,link,{type});
          close();
        });
        option.disabled=links.some(row=>row.other.id===other.id&&row.link.type===type);
      }
    }
  }
  const commands=[
    {label:"查看单词详情",run:()=>followSidebarRelation(book,other)},
    {label:"修改关联类型",run:()=>edit(false)},
    {label:"编辑关联说明",run:()=>edit(true)},null,
    {label:"解除关联",run:()=>book.run(()=>removeVocabularyRelation(book.store,link))}
  ];
  book.closeContextMenu=wbHtmlMenu(book,chip,commands,()=>{book.closeContextMenu=undefined;},undefined,true);
}
function bindSidebarRelationCard(book,chip,{other,link},dragging){
  const win=book.doc.defaultView;
  let timer,card,voice;
  function hide(){
    win.clearTimeout(timer);
    card?.remove();
    voice?.destroy();
    card=voice=undefined;
    if(book.hideRelationCard===hide)book.hideRelationCard=undefined;
  }
  function leave(){
    win.clearTimeout(timer);
    timer=win.setTimeout(hide,180);
  }
  function show(){
    if(!chip.isConnected||dragging()||book.closeContextMenu)return hide();
    const reading=vocabularyEntryReading(other,book.meaning(other));
    card=book.wbNode("div","zvb-rel-card");
    const head=lineWB(card);
    nodeWB(head,"strong",other.word,"flex:1;min-width:0;font-size:15px");
    nodeWB(head,"small",vocabularyRelationTypes[link.type]);
    nodeWB(card,"div",[reading.partOfSpeech,dictionaryMarkdownPreview(reading.meaning)||vt("no-meaning")].filter(Boolean).join(" "));
    if(link.note){
      nodeWB(card,"small","关联说明","display:block;margin-top:8px;color:var(--wb-muted)");
      nodeWB(card,"div",link.note,"white-space:pre-wrap");
    }
    const tools=lineWB(card);
    if(book.actions.pronunciation&&dictionaryWord(other.word)){
      voice=new WordPronunciation(book.doc,book.actions.pronunciation(other),key=>getString(key));
      voice.update(other.id,true);
      tools.append(voice.root,voice.message);
    }
    btnWB(tools,"查看详情 ↗",()=>followSidebarRelation(book,other)).style.marginInlineStart="auto";
    card.onmouseenter=()=>win.clearTimeout(timer);
    card.onmouseleave=leave;
    card.onkeydown=e=>{if(e.key==="Escape"){e.stopPropagation();hide();chip.focus();}};
    book.root.append(card);
    const bounds=book.root.getBoundingClientRect(),rect=chip.getBoundingClientRect();
    const above=rect.top-bounds.top,below=bounds.bottom-rect.bottom;
    const up=below<card.offsetHeight+10&&above>below;
    card.style.maxHeight=Math.max(40,(up?above:below)-10)+"px";
    card.style.top=(up?above-card.offsetHeight-4:rect.bottom-bounds.top+4)+"px";
    card.style.left=Math.max(4,Math.min(rect.left-bounds.left,bounds.width-card.offsetWidth-4))+"px";
  }
  chip.onmouseenter=()=>{
    win.clearTimeout(timer);
    if(card)return;
    book.hideRelationCard?.();
    book.hideRelationCard=hide;
    timer=win.setTimeout(show,300);
  };
  chip.onmouseleave=leave;
}
function renderSidebarRelations(book,entry,links){
  const section=book.wbNode("section","zvb-relations");
  const header=book.wbNode("div","zvb-section-label");
  const list=book.wbNode("div","zvb-rel-list");
  const state=book.relationStates??=new Map();
  if(!state.has(entry.id))state.set(entry.id,{});
  const view=state.get(entry.id);
  const toggle=book.wbNode("button","zvb-button");
  toggle.type="button";
  toggle.append(icon(book.doc,"swap"),book.doc.createTextNode("关联词 "+links.length),icon(book.doc,"chevronDown"));
  header.append(toggle);
  addSidebarRelationButton(book,entry,header,false);
  section.append(header,list);
  book.body.append(section);
  let source;
  const chips=links.map(row=>{
    const {other,link}=row;
    const chip=book.wbNode("button","zvb-rel-chip",other.word);
    chip.type="button";
    chip.style.setProperty("--rel",relationColors[link.type]);
    chip.setAttribute("aria-label",other.word+" · "+vocabularyRelationTypes[link.type]);
    chip.onclick=()=>followSidebarRelation(book,other);
    chip.oncontextmenu=e=>sidebarRelationMenu(book,chip,entry,row,links,e);
    chip.draggable=true;
    chip.ondragstart=e=>{
      book.hideRelationCard?.();
      source=link;
      e.stopPropagation();
      e.dataTransfer.setData("application/x-wordbook-relation",entry.id);
      e.dataTransfer.effectAllowed="move";
    };
    chip.ondragover=e=>{
      if(!source||source===link)return;
      e.preventDefault();
      e.stopPropagation();
      const rect=chip.getBoundingClientRect();
      chip.dataset.drop=e.clientX>rect.left+rect.width/2?"after":"before";
    };
    chip.ondragleave=()=>delete chip.dataset.drop;
    chip.ondragend=()=>{
      source=undefined;
      for(const button of chips)delete button.dataset.drop;
    };
    chip.ondrop=e=>{
      if(!source||source===link)return;
      e.preventDefault();
      e.stopPropagation();
      const after=chip.dataset.drop==="after";
      delete chip.dataset.drop;
      moveVocabularyRelation(book.store,entry.relationId,source,link,after).catch(report);
      source=undefined;
    };
    bindSidebarRelationCard(book,chip,row,()=>!!source);
    list.append(chip);
    return chip;
  });
  const more=book.wbNode("button","zvb-rel-chip zvb-rel-more");
  more.type="button";
  list.append(more);
  function layout(){
    toggle.setAttribute("aria-expanded",String(!view.folded));
    list.hidden=!!view.folded;
    if(view.folded||!list.clientWidth)return;
    for(const chip of chips)chip.hidden=false;
    more.hidden=true;
    const top=chips[0].offsetTop;
    const second=chips.find(chip=>chip.offsetTop>top)?.offsetTop;
    if(second===undefined||chips.at(-1).offsetTop<=second)return;
    let n=chips.findIndex(chip=>chip.offsetTop>second);
    more.hidden=false;
    if(view.full){
      more.textContent="收起";
      return;
    }
    for(let i=n;i<chips.length;i++)chips[i].hidden=true;
    more.textContent="+"+(chips.length-n);
    while(n>0&&more.offsetTop>second){
      chips[--n].hidden=true;
      more.textContent="+"+(chips.length-n);
    }
  }
  toggle.onclick=()=>{view.folded=!view.folded;layout();};
  more.onclick=()=>{view.full=!view.full;layout();};
  layout();
  const Observer=book.doc.defaultView.ResizeObserver;
  if(Observer){
    let width;
    book.relationObserver=new Observer(()=>{
      if(width===section.clientWidth)return;
      width=section.clientWidth;
      layout();
    });
    book.relationObserver.observe(section);
  }
}
