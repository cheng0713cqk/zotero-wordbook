  function hasDeskFilter(f){
    return Boolean(f.include?.length||f.exclude?.length||f.state||f.meaning||f.forms||f.note||f.time);
  }
  function deskPredicate(f,q,now=new Date()){
    const today=now.setHours(0,0,0,0);
    const since=now.setDate(now.getDate()+1-([0,1,2,7,30][f.time]||0));
    return e=>{
      if(f.state&&e.mastered!==(f.state===2))return false;
      for(const k of ["meaning","forms","note"]){
        if(f[k]&&Boolean((k==="forms"?deskForms(e):e[k])?.trim())!==(f[k]===1))return false;
      }
      if(f.time&&(e.createdAt<since||(f.time===2&&e.createdAt>=today)))return false;
      if(!q)return true;
      const fields=[
        ()=>[e.word,e.baseForm].filter(Boolean).join(" "),()=>e.meaning,()=>deskForms(e),()=>e.note,
        ()=>ids(e).map(tagName).join(" "),()=>e.sources.map(s=>s.sentence).join(" "),
        ()=>e.sources.map(s=>s.title).join(" ")
      ];
      return fields.some((get,i)=>prefs.scope.includes(scopes[i])&&wbKey(get()||"").includes(q));
    };
  }
  function render(){
    if(closed)return;
    rows=data.entries.slice();navigator();
    const q=wbKey(search.value),f=filter;
    rows=tagFiltered({tagFilter:f,data},rows).filter(deskPredicate(f,q));
    const idx=names.indexOf(sort),value=e=>idx===8?e.createdAt:idx===9?e.updatedAt:idx===0?e.word:content(e)[idx];
    const keys=new Map(rows.map(e=>[e.id,value(e)]));
    rows.sort((a,b)=>{const x=keys.get(a.id),y=keys.get(b.id);return (desc?-1:1)*(typeof x==="number"?x-y:String(x).localeCompare(String(y)));});
    chosen=new Set(rows.filter(e=>chosen.has(e.id)).map(e=>e.id));
    if(!chosen.size&&rows.length)chosen.add(rows[0].id);
    if(chosen.size===1)limit=Math.max(limit,rows.findIndex(e=>chosen.has(e.id))+1);
    showDirection(direction,desc);sortBox.value=sort;
    view.textContent=prefs.table?"卡片视图":"表格视图";
    view.hidden=mode===baseQueue;
    columns.hidden=mode===baseQueue||!prefs.table;
    filters.textContent=hasDeskFilter(filter)?"筛选 •":"筛选";
    drawRows();drawDetail();
  }
  function clickRow(e,x){
    flush();
    if(e.shiftKey&&rows.some(y=>y.id===anchor)){
      const i=rows.findIndex(y=>y.id===anchor),j=rows.indexOf(x);
      chosen=new Set(rows.slice(Math.min(i,j),Math.max(i,j)+1).map(y=>y.id));
    }else{
      if(e.ctrlKey||e.metaKey)chosen.has(x.id)?chosen.delete(x.id):chosen.add(x.id);
      else chosen=new Set([x.id]);
      anchor=x.id;
    }
    highlight();detail.scrollTop=0;drawDetail();
  }
  function highlight(){
    for(const item of list.querySelectorAll(".row")){
      const selected=chosen.has(item.dataset.id);
      item.classList.toggle("active",selected);
      item.classList.toggle("current",selected&&(chosen.size===1||item.dataset.id===anchor));
    }
    const done=rows.filter(x=>x.mastered).length;
    footer.textContent=mode===baseQueue
      ?"当前 "+rows.length+" / "+data.entries.filter(distinctVocabularyBaseForm).length+" 个待改原形词条　 ·　已选择 "+chosen.size
      :"当前 "+rows.length+" / "+data.entries.length+" 个词条　 ·　学习中 "+(rows.length-done)+"　已掌握 "+done+"　 ·　已选择 "+chosen.size;
  }
  let finishColumnResize;
  function drawRows(){
    finishColumnResize?.();
    const {scrollTop,scrollLeft}=list;list.replaceChildren();
    const pending=mode===baseQueue;
    const entryNames=pending?new Set(data.entries.map(entry=>wbKey(entry.word))):null;
    if(!rows.length){
      const message=store.error?"词库读取失败，请检查备份":
        pending&&!data.entries.some(distinctVocabularyBaseForm)?"没有待改原形的词条":"没有匹配的单词";
      n(list,"p",message,"padding:20px");
    }
    let table;
    if(!pending&&prefs.table&&rows.length){
      table=n(list,"table");
      const colgroup=n(table,"colgroup");
      const head=n(n(table,"thead"),"tr");
      const minWidth=name=>name==="单词"?100:60;
      const columnWidth=name=>Math.max(minWidth(name),Number(prefs.widths[name])||(name==="单词"?168:125));
      const syncTableWidth=()=>{table.style.width=prefs.cols.reduce((total,name)=>total+columnWidth(name),0)+"px";};
      for(const name of prefs.cols){
        const col=n(colgroup,"col");
        col.style.width=columnWidth(name)+"px";
        const th=n(head,"th",name+(sort===name?(desc?" ↓":" ↑"):""));
        th.oncontextmenu=e=>{e.preventDefault();columnDialog();};
        th.draggable=true;
        th.ondragstart=e=>{drag={col:name};e.dataTransfer.setData("text/plain",name);};
        th.ondragover=e=>e.preventDefault();
        th.ondrop=e=>{e.preventDefault();if(drag?.col){prefs.cols=reorderWB(prefs.cols,prefs.cols.indexOf(drag.col),prefs.cols.indexOf(name));save();drawRows();}};
        th.onclick=()=>{desc=sort===name?!desc:false;sort=name;render();};
        const handle=n(th,"span");
        handle.className="desk-col-resize";
        handle.title="拖动调整「"+name+"」列宽";
        handle.tabIndex=0;
        handle.setAttribute("role","separator");
        handle.setAttribute("aria-label",handle.title);
        handle.setAttribute("aria-orientation","vertical");
        handle.setAttribute("aria-valuemin",String(minWidth(name)));
        handle.setAttribute("aria-valuenow",String(columnWidth(name)));
        const resize=width=>{
          prefs.widths[name]=Math.max(minWidth(name),Math.round(width));
          col.style.width=prefs.widths[name]+"px";
          handle.setAttribute("aria-valuenow",String(prefs.widths[name]));
          syncTableWidth();
        };
        handle.onclick=e=>{e.preventDefault();e.stopPropagation();};
        handle.ondragstart=e=>{e.preventDefault();e.stopPropagation();};
        handle.onkeydown=e=>{
          if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
          e.preventDefault();e.stopPropagation();
          resize(columnWidth(name)+(e.key==="ArrowLeft"?-10:10));
          save();
        };
        handle.onpointerdown=e=>{
          if(e.button!==0)return;
          e.preventDefault();e.stopPropagation();
          finishColumnResize?.();
          th.draggable=false;
          handle.setAttribute("data-resizing","");
          const start=th.getBoundingClientRect().width;
          const move=event=>{
            if(event.pointerId!==e.pointerId)return;
            event.preventDefault();event.stopPropagation();
            resize(start+event.clientX-e.clientX);
          };
          const finish=()=>{
            w.removeEventListener("pointermove",move,true);
            w.removeEventListener("pointerup",end,true);
            w.removeEventListener("pointercancel",end,true);
            w.removeEventListener("blur",finish);
            handle.removeAttribute("data-resizing");
            th.draggable=true;
            finishColumnResize=undefined;
            save();
          };
          const end=event=>{if(event.pointerId===e.pointerId)finish();};
          finishColumnResize=finish;
          w.addEventListener("pointermove",move,true);
          w.addEventListener("pointerup",end,true);
          w.addEventListener("pointercancel",end,true);
          w.addEventListener("blur",finish);
        };
      }
      syncTableWidth();
    }
    const host=table?n(table,"tbody"):list;
    for(const x of rows.slice(0,limit)){
      const r=n(host,table?"tr":"div");r.className=table?"row":"row desk-card";r.dataset.id=x.id;
      r.onclick=e=>clickRow(e,x);
      r.oncontextmenu=e=>{e.preventDefault();if(!chosen.has(x.id))clickRow({},x);context(e,x);};
      r.draggable=true;
      r.ondragstart=e=>{drag={wordId:x.id,words:chosen.has(x.id)?new Set(chosen):new Set([x.id])};e.dataTransfer.setData("text/plain",x.word);};
      const values=content(x);
      if(table){
        const audioColumn=prefs.cols.includes("单词")?"单词":prefs.cols[0];
        for(const k of prefs.cols){
          const i=names.indexOf(k);
          const text=i===8||i===9?date(values[i]):values[i];
          const td=n(r,"td",k===audioColumn?null:text);
          td.title=String(text??"");
          if(k===audioColumn){
            const cell=n(td,"div");cell.className="desk-table-audio-cell";
            n(cell,"span",text).className="desk-table-audio-text";
            addAudioButton(cell,x);
          }else if(i===4){
            td.replaceChildren();readTags(td,x,data,2);
          }
        }
      }else{
        const top=n(r,"div");top.className="desk-card-top";
        const base=pending?distinctVocabularyBaseForm(x):undefined;
        if(base){
          const pair=n(top,"span");pair.className="desk-base-pair";
          n(pair,"strong",x.word);
          n(pair,"span","→");
          n(pair,"span",base).className="desk-base-target";
        }else n(top,"strong",x.word);
        if(values[2])n(top,"small",values[2]);
        n(top,"span",null,"flex:1");
        addAudioButton(top,x);
        const state=n(top,"span",values[3]);state.className="zvb-word-state";state.dataset.mastered=String(x.mastered);
        n(r,"div",values[1]||"待补充释义").className="desk-card-preview";
        const bot=line(r);readTags(bot,x,data,2);n(bot,"small",values[6]+" 篇文献","margin-inline-start:auto");
        if(base){
          if(entryNames.has(wbKey(base)))
            n(bot,"small","原形已存在").className="desk-base-conflict";
          else addBaseFormButton(bot,store,x,info,{label:"改为原形",beforeSave:()=>wbDeskBeforeSave(x.id)});
        }
      }
    }
    highlight();list.scrollTop=scrollTop;list.scrollLeft=scrollLeft;
  }
  function addAudioButton(parent,entry,withLabel=false){
    const button=b(parent,"",()=>play(entry));
    button.className="desk-audio";
    button.style.cssText="";
    button.title="播放发音";
    button.setAttribute("aria-label","播放 "+entry.word+" 的发音");
    button.append(icon(doc,"volume"));
    if(withLabel)button.append(doc.createTextNode("发音"));
  }
  function play(x){
    audio?.destroy();
    audio=new WordPronunciation(doc,actions.pronunciation(x),k=>getString(k));
    // The player needs a connected root. The desk supplies its own playback buttons.
    audio.root.style.display="none";
    audio.message.style.cssText="position:absolute;inset:auto 14px 36px auto;z-index:30;max-width:calc(100% - 28px);padding:6px 10px;background:Canvas;color:CanvasText;border:1px solid var(--line);border-radius:6px";
    root.append(audio.root,audio.message);
    audio.update(x.id,true);
    return audio.play();
  }
  function applyTags(set,op,tag,to){
    return mutateTags(d=>{for(const x of d.entries)if(set.has(x.id)){
      x.tagIds=changeTags(x.tagIds,op,tag,to);x.updatedAt=Date.now();
    }});
  }
  function mastery(set,val){return setVocabularyMastered(store,set,val);}
  async function remove(set){
    if(!Services.prompt.confirm(w,"移入回收站","将选中的 "+set.size+" 个词条移入回收站？"))
      return;
    const removed=await removeVocabularyEntries(store,set);
    if(removed.length)
      offerUndo(doc,"已移入回收站 · "+removed.length+" 个词条",()=>undoTrash(doc,store,removed));
  }
  function exportSelection(entries,selection){
    return actions.exportAnki({...data,entries:entries.filter(entry=>selection.has(entry.id))});
  }
  function batch(p,set){
    const picked=data.entries.filter(x=>set.has(x.id)),done=picked.filter(e=>e.mastered).length;
    n(p,"h2","已选择 "+set.size+" 个单词");n(p,"p","学习中 "+(set.size-done)+"　已掌握 "+done);
    n(p,"h3","标签管理");
    const opts=data.tags.map(t=>[t.id,t.name]);
    if(opts.length){
      for(const t of data.tags){
        const r=line(p),count=picked.filter(e=>ids(e).includes(t.id)).length;
        const input=check(r,t.name,count===set.size,v=>applyTags(set,v?"add":"remove",t.id).catch(report));
        input.indeterminate=!!count&&count<set.size;n(r,"small",count+" / "+set.size);
      }
      const r=line(p),from=sel(r,opts,opts[0][0]),op=sel(r,[["first","设置首位"],["add","添加"],["remove","移除"],["replace","替换为"]],"first",v=>to.hidden=v!=="replace"),to=sel(r,opts,opts[0][0]);to.hidden=true;
      b(r,"应用",()=>applyTags(set,op.value,from.value,to.value));
    }else b(p,"新建标签",()=>manageTags(doc,null,adapter));
    n(p,"h3","学习状态");
    const a=line(p);b(a,"标为已掌握",()=>mastery(set,true));b(a,"标为学习中",()=>mastery(set,false));
    const bot=line(p);b(bot,"导出 Anki",()=>exportSelection(data.entries,set));b(bot,"删除所选单词",()=>remove(set)).style.color="#dc5454";
  }
