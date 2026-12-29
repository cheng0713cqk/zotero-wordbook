// Session data is shared across windows. Never retain a closed window in the search job.
let paperDialog, paperSession;
function clearPaperSearch(){
  paperDialog?.close();
  paperSession=undefined;
}
function paperHotkey(event,doc,select){
  if(!matchesVocabularyShortcut(event,getPref("paperShortcut")))return false;
  event.preventDefault();event.stopPropagation();
  openPaperDialog(doc,select);
  return true;
}
function paperFolders(){
  const rows=[];
  for(const library of Zotero.Libraries.getAll()){
    if(!["user","group"].includes(library.libraryType))continue;
    const collections=Zotero.Collections.getByLibrary(library.libraryID,true);
    const byId=new Map(collections.map(c=>[c.id,c]));
    for(const c of collections){
      const names=[c.name];
      let parent=byId.get(c.parentID);
      while(parent&&names.length<=collections.length){
        names.unshift(parent.name);
        parent=byId.get(parent.parentID);
      }
      rows.push({id:c.id,library:library.name,name:c.name,depth:names.length,path:[library.name,...names].join(" / ")});
    }
  }
  return rows;
}
function paperScope(id,children){
  if(!id)return;
  const collection=Zotero.Collections.get(id);
  if(!collection||collection.deleted)throw Error("分类已删除，请重新选择分类");
  const scope=new Set([id]);
  if(children)for(const c of Zotero.Collections.getByParent(id,true))scope.add(c.id);
  return scope;
}
function paperFolderPicker(parent,state){
  const wrap=nodeWB(parent,"div",null,"position:relative;min-width:0");
  const trigger=btnWB(wrap,"",()=>{
    menu.hidden=!menu.hidden;
    if(!menu.hidden){filter.value="";draw();filter.focus();}
  });
  trigger.style.cssText+=";max-width:min(300px,65vw);overflow:hidden;white-space:nowrap;text-overflow:ellipsis";
  const menu=nodeWB(wrap,"div",null,"position:absolute;top:100%;left:0;z-index:2;width:min(340px,76vw);padding:8px;border:1px solid #8886;border-radius:8px;background:Canvas;box-shadow:0 4px 16px #0002");
  menu.hidden=true;
  const filter=inputWB(menu,"search","");
  filter.placeholder="搜索分类";filter.style.width="100%";
  const tree=nodeWB(menu,"div",null,"overflow:auto;max-height:min(32vh,280px);margin:6px 0");
  const children=checkWB(menu,"包含子分类",state.children,v=>state.children=v);
  function choose(row){
    state.folder=row?.id;
    trigger.title=row?.path||"全部文献";
    trigger.textContent=(row?.name||"全部文献")+" ▾";
    children.disabled=!row;
    menu.hidden=true;
  }
  function draw(){
    tree.replaceChildren();
    const q=filter.value.trim().toLowerCase();
    function option(row){
      const label=row?(q?row.path:row.name):"全部文献";
      const item=btnWB(tree,(state.folder===row?.id?"✓ ":"")+label,()=>choose(row));
      item.style.cssText+=";display:block;text-align:left;width:100%;border:0;margin:2px 0;padding-left:"+(6+(q?0:(row?.depth||0)*13))+"px";
      item.title=row?.path||label;
    }
    option();
    let library;
    for(const row of paperFolders()){
      if(!row.path.toLowerCase().includes(q))continue;
      const name=row.library;
      if(!q&&library!==name){nodeWB(tree,"strong",name);library=name;}
      option(row);
    }
  }
  filter.oninput=draw;
  parent.parentNode.parentNode.addEventListener("mousedown",e=>{if(!wrap.contains(e.target))menu.hidden=true;});
  choose(state.folder?paperFolders().find(c=>c.id===state.folder):undefined);
  return ()=>menu.hidden=true;
}
function paperEntry(task){
  if(task)return previousEntry(getVocabularyStore().snapshot().entries,task);
}
function updatePaper(task){
  if(paperSession?.task===task)paperDialog?.render();
}
async function translatePaper(task,itemID){
  if(task.meaning)return task.meaning;
  if(!Zotero.PDFTranslate?.api?.translate)return "";
  if(!task.translation){
    task.failed=false;
    task.translation=lookup(task.word,itemID).then(r=>{
      task.meaning=r.meaning;
      task.failed=!task.meaning;
      return task.meaning;
    }).catch(()=>{task.failed=true;return "";}).finally(()=>{
      task.translation=null;
      updatePaper(task);
    });
    updatePaper(task);
  }
  return task.translation;
}
async function runPaperSearch(state,term,max){
  const task=state.task={...term,term,language:"auto",pattern:paperPattern(term.word,state.sensitive),
    rows:[],status:"正在检索全文索引…",searching:true};
  state.scroll=0;state.visible=40;
  const alive=()=>paperSession===state&&state.task===task&&task.searching;
  try{
    const scope=paperScope(state.folder,state.children);
    task.meaning=paperEntry(task)?.meaning||"";
    if(!task.meaning&&getPref("paperAutoLookup"))void translatePaper(task);
    updatePaper(task);
    const rules=state.rules||readPaperRules();
    const rows=await paperCandidates(term.word,rules,alive,scope);
    const skipped=await scanPapers(rows,task.pattern,max,alive,row=>{
      task.rows.push(row);
      if(task.rows.length<=40)updatePaper(task);
    },(i,total)=>{
      task.status="已检查 "+i+" / "+total+" · 匹配 "+task.rows.length+" 篇";
      updatePaper(task);
    },rules.policy);
    const marked=task.rows.filter(r=>r.marked).length;
    const expanded=rules.policy==="fallback"&&!marked&&rows.some(r=>!r.marked);
    if(alive())task.status=(expanded?"已标注无匹配，已扩大范围 · ":"")+
      (task.rows.length?"已返回 "+task.rows.length+" 篇 · 已标注 "+marked+" · 未标注 "+(task.rows.length-marked):"索引中未找到整词")+
      (skipped?" · "+skipped+" 个附件缓存不可读":"");
  }catch(error){
    if(alive()){report(error);task.status="检索失败，请检查分类和全文索引后重试";}
  }finally{task.searching=false;updatePaper(task);}
}
async function paperAction(task,row,save){
  if(task.busy)return;
  const entry=paperEntry(task);
  if(save&&entry)return paperDialog?.jump(entry.id);
  const alive=()=>paperSession?.task===task;
  task.busy=true;task.message=save?"正在收藏…":"正在定位原文…";updatePaper(task);
  try{
    const input=paperHitInput(row);
    if(!alive())return;
    if(!save){
      await openVocabularySource(input.source);
      task.message="";
      if(alive())paperDialog?.close();
      return;
    }
    const meaning=task.meaning||(getPref("saveLookup")?await translatePaper(task,row.id):"");
    if(!alive())return;
    await collectSelection({...task.term,...input,meaning,language:"auto",createOnly:true});
    task.message="已收藏，可点击跳转";
  }catch(error){task.message=String(error.message||error);}
  finally{task.busy=false;updatePaper(task);}
}
function openPaperDialog(doc,select,word){
  if(paperDialog?.doc===doc&&!word){paperDialog.query.focus();return;}
  paperDialog?.close();
  const state=paperSession??={query:"",scroll:0,visible:40};
  for(const [field,key] of [["sensitive","paperCase"],["children","paperChildren"],["count","paperLimit"]]){
    const value=getPref(key);
    if(state[key]!==value){state[field]=value;state[key]=value;}
  }
  const {body,close}=layer(doc,"文献查词",true);
  const panel=body.parentNode,n=nodeWB,b=btnWB,line=lineWB;
  panel.style.cssText+=";width:min(900px,94vw);height:82vh;display:flex;flex-direction:column;overflow:hidden";
  body.style.cssText="display:flex;flex-direction:column;min-height:0;flex:1";
  body.className="zvb-paper-search";
  n(body,"style",`
    .zvb-paper-search *{box-sizing:border-box}
    .zvb-paper-search [hidden]{display:none!important}
    .zvb-paper-search input:not([type=checkbox]){font:inherit;color:inherit;background:Canvas;padding:7px;border:1px solid #8886;border-radius:6px}
    .zvb-paper-search button:hover{filter:brightness(.94);outline:1px solid #8885}
    .zvb-paper-search .zvb-st-pronunciation button{display:flex;align-items:center;padding:5px;color:inherit;cursor:pointer}
    .zvb-paper-search svg{width:16px;height:16px}
    .zvb-paper-search small{color:GrayText}
  `);
  const head=line(body);
  const query=inputWB(head,"search",word||state.query);
  query.placeholder="输入单词或短语，按 Enter 搜索";
  query.style.cssText="flex:1;min-width:100px";
  const submit=b(head,"搜索",run);
  submit.style.cssText+=";background:#2864dc;color:white;padding:7px 20px;font-weight:600";
  const controls=line(body);
  const hidePicker=paperFolderPicker(controls,state);
  const filterButton=b(controls,"筛选",()=>{
    hidePicker();
    const popup=layer(doc,"临时检索筛选",true);
    let draft=state.rules?JSON.parse(JSON.stringify(state.rules)):readPaperRules();
    const editor=n(popup.body,"div");
    paperRuleEditor(editor,draft,r=>draft=r,readPaperRules);
    const bar=line(popup.body);
    n(bar,"small","仅应用于本次查词会话","flex:1");
    b(bar,"取消",popup.close);
    b(bar,"应用",()=>{
      state.rules=JSON.stringify(draft)===JSON.stringify(readPaperRules())?undefined:draft;
      markFilter();popup.close();
      if(query.value.trim())return run();
    });
  });
  function markFilter(){
    filterButton.title="临时检索筛选";
    filterButton.style.color=state.rules?"#3478ef":"inherit";
    filterButton.textContent=state.rules?"筛选 •":"筛选";
  }
  markFilter();
  const sensitive=checkWB(controls,"区分大小写",state.sensitive);
  n(controls,"span","返回");
  const count=inputWB(controls,"number",state.count);
  count.min=1;count.step=1;count.placeholder="全部";count.style.width="80px";
  n(controls,"span","篇");
  const status=n(controls,"small","仅搜索已索引的 PDF","margin-left:auto");
  const stop=b(controls,"停止",()=>{
    const t=state.task;t.searching=false;t.status="已停止 · "+t.rows.length+" 篇";render();
  });
  const summary=n(body,"div",null,"max-height:23vh;overflow:auto");
  const list=n(body,"div",null,"flex:1;min-height:0;overflow:auto;border-top:1px solid #8884;padding:0 5px");
  const actions=notebookActions(doc,()=>null);
  let task,entry,limit=0,player,gloss,message,translate,link,shownBusy,shownEntry;
  function remember(){
    state.query=query.value;state.count=count.value;state.sensitive=sensitive.checked;
  }
  function jump(id){
    close();
    if(select)return select(id);
    const win=doc.defaultView;
    return openVocabularyNotebook(getWindowReader(win),id,win);
  }
  function render(){
    stop.hidden=!state.task?.searching;
    if(!state.task)return;
    if(task!==state.task){
      task=state.task;entry=paperEntry(task);
      list.replaceChildren();limit=0;
      player?.destroy();summary.replaceChildren();
      const title=line(summary);
      n(title,"strong",task.word,"font-size:19px");
      player=new WordPronunciation(doc,actions.pronunciation(task),key=>getString(key),{showVariants:false});
      player.update(task.word,true);title.append(player.root,player.message);
      translate=b(title,"查释义",()=>translatePaper(task));
      message=n(title,"small","");
      link=b(title,"✓ 已收藏 ↗",()=>entry&&jump(entry.id));
      link.style.marginLeft="auto";
      gloss=n(summary,"div",null,"white-space:pre-wrap;margin:4px 0 10px;overflow-wrap:anywhere");
    }
    status.textContent=task.status;
    link.hidden=!entry;
    message.textContent=task.message||"";
    translate.hidden=!!(entry?.meaning||task.meaning)||!Zotero.PDFTranslate?.api?.translate;
    translate.disabled=!!task.translation;
    translate.textContent=task.translation?"查询中…":task.failed?"重新查释义":"查释义";
    const value=entry?.meaning||task.meaning||"";
    if(gloss.raw!==value){
      gloss.raw=value;gloss.textContent=value?dictionaryMarkdownPreview(value):"";
    }
    gloss.hidden=!value;
    const label=entry?"✓ 已收藏 ↗":"＋ 收藏";
    if(shownBusy!==task.busy||shownEntry!==entry){
      for(const button of list.querySelectorAll(".paper-save")){
        button.textContent=label;button.disabled=!!task.busy;
      }
      shownBusy=task.busy;shownEntry=entry;
    }
    while(limit<Math.min(task.rows.length,state.visible)){
      const row=task.rows[limit++];
      const card=n(list,"div",null,"margin:10px 0;padding:14px 16px;border:1px solid #8884;border-radius:10px");
      n(card,"strong",limit+"　"+row.title);
      n(card,"div",[row.author,row.year||"年份不详",row.annotations?row.annotations+" 条标注":"",row.words?row.words+" 个生词":""].filter(Boolean).join(" · "),"color:GrayText;font-size:13px");
      const sentence=n(card,"p",null,"font-size:16px;line-height:1.7");
      sentence.append(doc.createTextNode(row.before));n(sentence,"mark",row.match);sentence.append(doc.createTextNode(row.after));
      const bar=line(card);bar.style.justifyContent="flex-end";
      b(bar,"复制原句",()=>actions.copy(row.sentence));
      b(bar,"打开原文 ↗",()=>paperAction(task,row,false));
      const save=b(bar,label,()=>paperAction(task,row,true));
      save.className="paper-save";save.disabled=!!task.busy;
    }
  }
  list.onscroll=()=>{
    if(task&&limit<task.rows.length&&list.scrollTop+list.clientHeight>=list.scrollHeight-300){
      state.visible+=40;render();
    }
  };
  function run(){
    hidePicker();remember();
    const term=vocabularyTerm(state.query.trim()),max=Number(state.count);
    if(!term||term.word.length>256){query.focus();status.textContent="请输入有效单词或短语";return;}
    if(count.validity.badInput||state.count&&(!Number.isSafeInteger(max)||max<1)){
      status.textContent="篇数请填正整数，留空返回全部";count.focus();return;
    }
    list.scrollTop=0;
    return runPaperSearch(state,term,max);
  }
  query.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();run();}};
  const store=getVocabularyStore();
  const unsubscribe=store.subscribe(()=>{entry=paperEntry(task);render();});
  paperDialog={doc,close,query,render,jump};
  close.before=()=>{remember();state.scroll=list.scrollTop;};
  close.after=()=>{
    unsubscribe();player?.destroy();paperDialog=undefined;
  };
  render();list.scrollTop=state.scroll;query.focus();
  if(word)run();
}
