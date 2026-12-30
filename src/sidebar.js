// Render PDF and snapshot excerpts as text, using the same matching rules in both views.
function appendWordbookSentence(line,source,word){
  const text=typeof source==="string"&&source.trim()?source:word;
  let cursor=0;
  for(const hit of vocabularyTextMatches(text,[word])){
    const mark=el(line.ownerDocument,"mark","",text.slice(hit.from,hit.to));
    line.append(text.slice(cursor,hit.from),mark);
    cursor=hit.to;
  }
  line.append(text.slice(cursor));
}
// Shared presentation primitives for list, detail and review.
const wbSidebarMethods={
  wbNode(tag,css="",label){return el(this.doc,tag,css,label);},
  wbCounter(index,rows){return [index+1,rows.length].join(" / ");},
  wbBackButton(){
    const prev=!this.review&&this.relationHistory?.at(-1);
    const button=this.button("back","back",()=>prev?followSidebarRelation(this):this.back());
    button.append(this.wbNode("span","zvb-back-label",prev?prev.word:vt("title")));
    if(prev)this.label(button,"返回 "+prev.word);
    return button;
  },
  back(){
    this.review=this.selected=this.editingId=undefined;
    this.render();
  },
  entries(){
    const paper=this.all?null:this.actions.paper();
    if(!this.all&&!paper)return [];
    const key=JSON.stringify([paper,this.sort,this.filter,this.search.value]);
    const cached=this.listCache;
    if(!cached||cached.data!==this.data||cached.key!==key){
      const entries=vocabularyView(this.data.entries,this.search.value,paper,this.filter,this.sort);
      this.listCache={entries,key,data:this.data};
    }
    return tagFiltered(this,this.listCache.entries);
  },
  meaning(item){return vocabularyMeaning(item,this.all?null:this.actions.paper());},
  wbList(){
    const items=this.entries();
    this.toolsStats.replaceChildren();
    if(this.store===store2)tagTools(this,items);
    if(!this.all&&!this.search.value&&this.actions.reader?.())appendStats(this,this.toolsStats);
    if(!items.length){
      this.body.append(this.wbNode("p","zvb-empty",vt(this.search.value?"no-results":"empty")));
      return;
    }
    const fragment=this.doc.createDocumentFragment();
    for(let i=0;i<Math.min(items.length,this.listLimit);i++)fragment.append(this.wbRow(items[i]));
    if(items.length>this.listLimit){
      const nextPage=()=>{this.listLimit=Math.min(items.length,this.listLimit+100);this.render();};
      fragment.append(this.button("show-more","chevronDown",nextPage,true));
    }
    this.body.append(fragment);
  },
  wbHideDefinition(){
    this.hideRelationCard?.();
    if(this.definitionTimer!==undefined)clearTimeout(this.definitionTimer);
    this.definitionTimer=undefined;
    this.definitionTip?.remove();
    this.definitionTip=undefined;
  },
  wbRow(item){
    const {word,id,mastered}=item;
    const row=this.button("details",null,()=>this.show(id));
    row.classList.add("zvb-word-row");
    Object.assign(row.dataset,{entryId:id,word});
    row.setAttribute("aria-keyshortcuts","Shift+F10");
    const menu=e=>{
      const mouse=e.type==="contextmenu";
      if(!mouse && e.key!=="ContextMenu" && !(e.shiftKey&&e.key==="F10"))return;
      if(this.openWordMenu(item,row,mouse?{x:e.clientX,y:e.clientY}:undefined)){
        e.stopPropagation();
        e.preventDefault();
      }
    };
    for(const type of ["keydown","contextmenu"])row.addEventListener(type,menu);
    const reading=vocabularyEntryReading(item,this.meaning(item));
    const pos=reading.partOfSpeech;
    const label=vt(mastered?"mastered":"learning");
    const badge=this.wbNode("span","zvb-word-state",label);
    badge.dataset.mastered=String(mastered);
    const head=this.wbNode("div","zvb-row-word");
    head.append(this.wbNode("strong","",word));
    if(pos)head.append(this.wbNode("span","zvb-row-pos",pos));
    head.append(badge);
    const text=this.wbNode("div","zvb-row-text");
    const meaning=item.edited?item.meaning:reading.meaning;
    const summary=dictionaryMarkdownPreview(meaning);
    text.append(head,this.wbNode("span","zvb-preview",summary||vt("no-meaning")));
    readTags(text,item,this.data);
    if(this.batch){
      const box=inputWB(row,"checkbox",this.batch.has(id),checked=>{
        if(checked)this.batch.add(id);else this.batch.delete(id);
        this.render();
      });
      box.addEventListener("click",e=>e.stopPropagation());
    }
    row.append(text,icon(this.doc,"chevron"));
    const primary=/^##\s/m.test(meaning)?dictionaryMarkdownPreview(meaning,true):summary;
    const extra=!item.edited&&reading.additional?dictionaryMarkdownPreview(reading.additional,true):"";
    const definition=[primary,extra].filter(Boolean).join("\n")||vt("no-meaning");
    row.removeAttribute("title");
    row.setAttribute("aria-description",definition);
    const hide=()=>this.wbHideDefinition();
    row.addEventListener("pointerenter",event=>{
      hide();
      if(event.pointerType==="touch"||this.closeContextMenu)return;
      this.definitionTimer=setTimeout(()=>{
        this.definitionTimer=undefined;
        if(!row.isConnected||this.closeContextMenu)return;
        const tip=this.wbNode("div","zvb-definition-tip",definition);
        tip.setAttribute("role","tooltip");
        this.definitionTip=tip;
        this.root.append(tip);
        const box=this.root.getBoundingClientRect(),line=row.getBoundingClientRect();
        const below=line.bottom-box.top+4,above=line.top-box.top-tip.offsetHeight-4;
        const y=below+tip.offsetHeight<=box.height-6?below:above;
        tip.style.top=Math.max(6,Math.min(y,box.height-tip.offsetHeight-6))+"px";
      },350);
    });
    for(const type of ["pointerleave","pointerdown","contextmenu","keydown"])row.addEventListener(type,hide);
    row.setAttribute("aria-label",[word,pos,label].filter(Boolean).join(" · "));
    return row;
  },
  itemIcon(ref){
    const node=this.wbNode("span","zvb-item-icon icon icon-css icon-item-type");
    node.setAttribute("aria-hidden","true");
    node.setAttribute("data-item-type",ref?this.actions.sourceIcon(ref):"document");
    return node;
  },
  source(ref,word,grouped=false){
    const box=this.wbNode("div","zvb-context"),line=this.wbNode("p","zvb-sentence");
    appendWordbookSentence(line,ref.sentence,word);
    const button=this.button("open-source",null,()=>this.run(()=>this.actions.open(ref),"opened"));
    const page=ref.kind==="snapshot"?vt("snapshot"):ref.pageLabel;
    const caption=[ref.title,page].join(" · ");
    const glyph=this.itemIcon(ref);
    glyph.classList.add("zvb-source-icon");
    button.classList.add("zvb-source");
    button.title=vt("open-source")+" · "+caption;
    button.append(glyph,this.wbNode("span","zvb-source-title",grouped?page:caption),icon(this.doc,"arrowUpRight"));
    box.append(line,button);
    return box;
  },
  wordHeading(item){
    const head=this.wbNode("div","zvb-word-heading");
    const title=this.wbNode("div","zvb-word-title");
    title.append(this.wbNode("h2","zvb-word",item.word));
    head.append(title);
    if(!this.actions.pronunciation||!dictionaryWord(item.word))return head;
    if(!this.pronunciation||this.pronunciationId!==item.id){
      this.pronunciation?.destroy();
      const t=key=>getString(key);
      this.pronunciation=new WordPronunciation(this.doc,this.actions.pronunciation(item),t);
      this.pronunciationId=item.id;
      this.pronunciation.update(item.id,true);
    }
    const {root,message}=this.pronunciation;
    head.append(root,message);
    return head;
  },
  wbNavigation(item){
    const bar=this.wbNode("div","zvb-detail-head");
    const tools=this.wbNode("div","zvb-word-navigation");
    const rows=this.entries(), pos=rows.findIndex(row=>row.id===item.id);
    if(pos>=0){
      tools.append(this.wbNode("span","zvb-word-position",this.wbCounter(pos,rows)));
      for(const [step,key,glyph] of [[-1,"previous-word","chevron"],[1,"next-word","chevron"]]){
        const neighbor=rows[pos+step];
        const move=this.button(key,glyph,()=>{if(neighbor)this.show(neighbor.id);});
        move.disabled=!neighbor;
        tools.append(move);
      }
    }
    const menu=this.button("word-actions","more",()=>{
      if(menu.getAttribute("aria-expanded")==="true")this.closeContextMenu?.();
      else this.openWordMenu(item,menu,undefined,true);
    });
    menu.setAttribute("aria-expanded","false");
    menu.setAttribute("aria-haspopup","menu");
    tools.append(menu);
    bar.append(this.wbBackButton(),tools);
    return bar;
  },
  wbDisclosure(css,states,key,initial){
    const panel=this.wbNode("details",css);
    panel.open=states.get(key)??initial;
    panel.addEventListener("toggle",()=>{if(panel.isConnected)states.set(key,panel.open);});
    return panel;
  },
  wbGloss(item,reading){
    const line=this.wbNode("div","zvb-glossline");
    const gloss=this.wbNode("div","zvb-gloss");
    renderVocabularyGloss(gloss,reading,(target,value)=>this.renderDefinition(target,item,value));
    line.append(gloss);
    if(reading.additional){
      const panel=this.wbDisclosure("zvb-additional",this.expandedSenses,item.id,false);
      const title=this.wbNode("summary"),extra=this.wbNode("div","zvb-additional-content");
      title.append(this.wbNode("span","",vt("more-meanings")),icon(this.doc,"chevronDown"));
      renderDictionaryMarkdown(extra,reading.additional);
      panel.append(title,extra);
      line.append(panel);
    }
    this.body.append(line);
  },
  wbContexts(item){
    const count=n=>this.wbNode("span","zvb-count",String(n));
    const label=this.wbNode("div","zvb-section-label");
    label.append(icon(this.doc,"textQuote"),this.wbNode("span","",vt("contexts")),count(item.sources.length));
    this.body.append(label);
    const groups=vocabularySourceGroups(item.sources,this.actions.paper());
    groups.forEach(({sources,current,key},i)=>{
      const ref=sources[0];
      const panel=this.wbDisclosure("zvb-context-group",this.contextGroups,item.id+":"+key,current||i===0);
      panel.dataset.single=String(item.sources.length===1);
      if(item.sources.length===1)panel.open=true;
      const title=this.wbNode("summary");
      title.title=ref.title;
      title.append(this.itemIcon(ref),this.wbNode("span","zvb-context-title",ref.title),count(sources.length),icon(this.doc,"chevronDown"));
      if(current)title.append(this.wbNode("span","zvb-current-paper",vt("current")));
      panel.append(title);
      for(const source of sources)panel.append(this.source(source,item.word));
      this.body.append(panel);
    });
  },
  renderDetail(item){
    const reading=vocabularyEntryReading(item,this.meaning(item));
    const heading=this.wordHeading(item);
    if(reading.metadata)heading.insertBefore(this.wbNode("div","zvb-pronunciation",reading.metadata),heading.children[1]??null);
    const toggle=state=>this.run(()=>this.setMastered(item.id,state));
    heading.append(wordStateToggle(this.doc,item,toggle));
    this.body.append(this.wbNavigation(item),heading);
    const links=this.store===store2?activeVocabularyRelations(this.data,item):[];
    if(this.store===store2)tagBar(this.body,()=>this.data.entries.find(row=>row.id===item.id),this,
      undefined,undefined,undefined,links.length?null:bar=>addSidebarRelationButton(this,item,bar,true));
    if(this.editingId===item.id)this.renderMeaningEditor(item);
    else this.wbGloss(item,reading);
    if(links.length)renderSidebarRelations(this,item,links);
    this.wbContexts(item);
    this.renderSupplement(item,reading);
  },
  renderDefinition(target,item,value){
    renderDictionaryResponse(target,value||vt("no-meaning"),{
      collapse:vt("definition-collapse"),expand:vt("definition-expand"),
      onToggle:open=>this.expandedDefinitions.set(item.id,open),
      expanded:this.expandedDefinitions.get(item.id)
    });
  }
};
