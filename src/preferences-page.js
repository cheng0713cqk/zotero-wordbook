const preferencePages=new WeakMap();

function renderPreferences(root){
  preferencePages.get(root)?.();
  const doc=root.ownerDocument,win=doc.defaultView;
  const n=nodeWB,b=btnWB;
  root.replaceChildren();
  root.style.maxWidth="none";
  root.style.padding="12px 16px";
  const page=n(root,"div");page.className="zvb-prefs";
  n(page,"style",`
    .zvb-prefs{color:CanvasText;display:grid;grid-template-columns:145px minmax(0,1fr);gap:12px 22px;max-width:1080px;align-items:start}
    .zvb-prefs *{box-sizing:border-box}
    .zvb-prefs h2{grid-column:1/-1;margin:0 0 4px;font-size:23px}
    .zvb-prefs h3{margin:0 0 12px;font-size:19px}
    .zvb-prefs h4{margin:16px 0 6px;font-size:14px}
    .zvb-prefs nav{display:grid;gap:4px}
    .zvb-prefs nav button{text-align:start;min-height:32px;background:transparent!important;border:0!important}
    .zvb-prefs nav button[aria-current=true]{background:light-dark(#e8efff,#243762)!important;color:light-dark(#1d4fa8,#b5ceff);font-weight:650}
    .zvb-prefs section{min-width:0;border:1px solid #8884;border-radius:10px;padding:14px 16px}
    .zvb-prefs [hidden]{display:none!important}
    .zvb-prefs .wb-pref-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:36px;padding:5px 0;border-bottom:1px solid #8883}
    .zvb-prefs .wb-pref-row>span:first-child{flex:1}
    .zvb-prefs input:not([type=checkbox]):not([type=range]):not([type=color]),.zvb-prefs select{max-width:58%;font:inherit;color:inherit;border:1px solid #8886;border-radius:6px;background:Canvas;padding:4px 6px}
    .zvb-prefs input[type=number]{width:82px}
    .zvb-prefs small{display:block;color:GrayText;margin:6px 0 10px}
    .zvb-prefs .wb-pref-list{margin:4px 0 12px}
    .zvb-prefs :is(button,input,select):focus-visible{outline:2px solid #3974db;outline-offset:2px}
    @media(max-width:580px){.zvb-prefs{grid-template-columns:1fr;gap:10px}.zvb-prefs nav{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `);
  n(page,"h2",vt("title"));
  const nav=n(page,"nav"),content=n(page,"div");
  nav.setAttribute("aria-label","单词本设置分类");
  const sections=[],bindings=new Map();
  let writing=null,active=false;
  function activate(current){
    for(const item of sections){
      item.panel.hidden=item!==current;
      if(item===current)item.button.setAttribute("aria-current","true");
      else item.button.removeAttribute("aria-current");
    }
  }
  function section(title){
    const panel=n(content,"section");
    n(panel,"h3",title);
    const button=b(nav,title,()=>{activate(item);if(panel===reading)syncOffset();});
    const item={panel,button};
    sections.push(item);
    panel.hidden=sections.length!==1;
    if(!panel.hidden)button.setAttribute("aria-current","true");
    return panel;
  }
  function row(parent,label){
    const wrap=n(parent,"label");wrap.className="wb-pref-row";
    n(wrap,"span",label);
    return wrap;
  }
  function write(key,value){
    const previous=writing;
    writing=key;
    try{setPref(key,value);}finally{writing=previous;}
  }
  function watch(key,update){
    if(!bindings.has(key))bindings.set(key,[]);
    bindings.get(key).push(update);
  }
  function numeric(input,raw,min,max,fallback,optional){
    if(!raw.trim()&&optional){input.value="";return null;}
    const value=raw.trim()?Number(raw):fallback;
    const next=Number.isFinite(value)?Math.round(Math.min(max,Math.max(min,value))):fallback;
    input.value=next??"";
    return next;
  }
  function choice(parent,label,key,options,{read=getPref,save=value=>write(key,value)}={}){
    const input=selectWB(row(parent,label),options,read(key),save);
    watch(key,()=>{input.value=String(read(key));});
    return input;
  }
  function toggle(parent,label,key){
    const input=inputWB(row(parent,label),"checkbox",!!getPref(key),value=>write(key,value));
    watch(key,()=>{input.checked=!!getPref(key);});
    return input;
  }
  function number(parent,label,key,min,max){
    const input=inputWB(row(parent,label),"number",getPref(key),raw=>write(key,numeric(input,raw,min,max,defaults[key],false)));
    input.min=min;input.max=max;
    watch(key,()=>{input.value=getPref(key);});
    return input;
  }
  function hint(parent,text){n(parent,"small",text);}
  const keyboard=section("快捷键");
  for(const [key,label] of [["shortcut",tr("收藏快捷键","Save shortcut")],["deskShortcut","打开单词本管理窗口"],["paperShortcut","文献查词"],["highlightShortcut","生词高亮开关"]]){
    const input=inputWB(row(keyboard,label),"text",getPref(key));
    bindWordbookShortcut(input,key);
    watch(key,()=>{input.value=displayWordbookShortcut(getPref(key));});
  }
  hint(keyboard,"点击输入框录入组合键。Backspace 清除，Delete 恢复默认。");
  n(keyboard,"h4","复习按键");
  for(const [action,key] of Object.entries(reviewShortcutKeys)){
    const input=inputWB(row(keyboard,vt(action)),"text","");
    bindWordbookShortcut(input,key);
    watch(key,()=>{input.value=displayWordbookShortcut(getPref(key));});
  }
  hint(keyboard,"复习支持单键和组合键，设置适用于侧栏和独立窗口。");

  const dictionary=section("查词与收藏");
  toggle(dictionary,tr("划词后自动查词","Look up selections"),"autoLookup");
  toggle(dictionary,vt("autoCollect"),"vocabulary.autoCollect");
  toggle(dictionary,tr("收藏时补全释义","Look up when saving"),"saveLookup");
  choice(dictionary,"默认发音口音","accent",[["uk","英音"],["us","美音"]]);
  hint(dictionary,Zotero.PDFTranslate?.api?.translate
    ?"已连接 Translate for Zotero。查词使用该插件中配置的服务。"
    :"未检测到 Translate for Zotero。可以继续手动收藏。");

  const reading=section("PDF 高亮与悬停");
  toggle(reading,vt("markWords"),"vocabulary.markWords");
  choice(reading,highlightBasisLabel,"tagMode",highlightBasisOptions,{
    save:value=>write("tagMode",value==="true")
  });
  hint(reading,"按标签高亮时使用词条首位标签的样式。单个标签的样式在标签管理中修改。");
  toggle(reading,"悬停显示词条","hover");
  number(reading,"悬停延迟（毫秒）","hoverDelay",0,3000);
  number(reading,"悬停卡片关闭延迟（毫秒）","hoverCloseDelay",0,3000);
  hint(reading,"鼠标离开标注后，卡片会等这段时间再关闭，移入卡片则保持打开。");
  const offsetRow=n(reading,"div");
  offsetRow.className="wb-pref-row";
  n(offsetRow,"span","下划线偏移量（px）");
  const slider=inputWB(offsetRow,"range",0),field=inputWB(offsetRow,"number",0);
  slider.style.cssText="flex:1;min-width:48px;max-width:190px";
  for(const control of [slider,field]){
    control.min="-10";control.max="10";control.step="0.5";
    control.setAttribute("aria-label","下划线偏移量（px）");
  }
  hint(reading,"负值向上，正值向下。以 100% 缩放为基准，每步 0.5 px，随 PDF 缩放。");
  const preview=n(reading,"div",null,"display:flex;align-items:center;gap:10px;padding:4px 10px;border:1px solid #8883;border-radius:8px;flex-wrap:wrap");
  n(preview,"small","效果预览 · 100%");
  const svg=tag=>doc.createElementNS("http://www.w3.org/2000/svg",tag);
  const sample=svg("svg"),text=svg("text"),box=svg("polygon");
  sample.setAttribute("viewBox","0 0 222 54");
  sample.style.cssText="width:222px;max-width:100%;height:auto";
  text.textContent="manufacturing";
  text.setAttribute("x","111");text.setAttribute("y","30");
  text.setAttribute("text-anchor","middle");text.setAttribute("fill","currentColor");
  text.style.font="28px Georgia,serif";
  sample.append(text);preview.append(sample);
  let stroke;
  function displayOffset(value,typing=false){
    slider.value=value;
    if(!typing)field.value=value;
    const width=(!reading.hidden&&text.getComputedTextLength?.())||176;
    const l=111-width/2,r=111+width/2;
    box.setAttribute("points",[l+",36",r+",36",r+",8",l+",8"].join(" "));
    stroke?.remove();
    stroke=drawWB(box,{style:"solid",width:1.5,color:"#3984ef",opacity:100},"manufacturing",value);
    if(stroke)sample.append(stroke);
  }
  function commitOffset(value){
    const px=wbClampOffset(value);
    displayOffset(px);
    write("underlineHalfPixels",px*2);
  }
  slider.oninput=()=>commitOffset(slider.valueAsNumber);
  field.oninput=()=>{
    if(Number.isFinite(field.valueAsNumber))displayOffset(wbClampOffset(field.valueAsNumber),true);
  };
  field.onchange=()=>Number.isFinite(field.valueAsNumber)?commitOffset(field.valueAsNumber):displayOffset(wbUnderlineOffset());
  const syncOffset=()=>displayOffset(wbUnderlineOffset());
  watch("underlineOffset",syncOffset);
  watch("underlineHalfPixels",syncOffset);
  syncOffset();
  const appearances=n(reading,"div");
  function renderPaints(){
    appearances.replaceChildren();
    for(const [key,label] of [["learning","学习中"],["mastered","已掌握"],["empty","未添加标签"]]){
      const paint=paints()[key];
      n(appearances,"h4",label);
      styleEditor(appearances,paint,()=>write("paints",JSON.stringify({...paints(),[key]:paint})));
    }
  }
  renderPaints();
  watch("paints",renderPaints);

  const tags=section("标签");
  const masteryToggle=toggle(tags,"标为已掌握时自动添加标签","masteryTagEnabled");
  const masteryTagSettings=nodeWB(tags,"div");
  const tagName=inputWB(row(masteryTagSettings,"添加标签"),"text",getPref("masteryTagName"),value=>write("masteryTagName",value.trim()));
  tagName.placeholder="已掌握";
  watch("masteryTagName",()=>{tagName.value=getPref("masteryTagName");});
  choice(masteryTagSettings,"添加位置","masteryTagPosition",[["first","首位"],["last","末尾"]]);
  toggle(masteryTagSettings,"恢复学习中时自动移除自动添加的标签","masteryTagRemove");
  const showMasteryTagSettings=()=>{masteryTagSettings.hidden=!getPref("masteryTagEnabled");};
  masteryToggle.addEventListener("change",showMasteryTagSettings);
  watch("masteryTagEnabled",showMasteryTagSettings);
  showMasteryTagSettings();
  choice(tags,"新标签添加位置","tagFirst",[["false","末尾"],["true","首位"]],{
    save:value=>write("tagFirst",value==="true")
  });
  b(lineWB(tags),"管理标签",()=>manageTags(doc));

  const sidebar=section("侧栏");
  choice(sidebar,"默认范围","sidebarScope",[["paper","当前论文"],["all","全部生词"]]);
  choice(sidebar,"默认学习状态","sidebarFilter",["all","learning","mastered"].map(value=>[value,vt("filter-"+value)]));
  choice(sidebar,"默认词条排序","sidebarSort",sidebarSortOptions.map(value=>[value,vt("sort-"+value)]));
  hint(sidebar,"默认范围、学习状态和排序在新打开侧栏时生效。");

  const desk=section("独立窗口");
  n(desk,"h4","默认排序");
  const directionOptions=[["false","正序 ↑"],["true","倒序 ↓"]];
  choice(desk,"词条排序","deskSort",deskColumns.map(value=>[value,value]));
  choice(desk,"词条排序方向","deskDesc",directionOptions,{save:value=>write("deskDesc",value==="true")});
  choice(desk,"来源文献排序","paperSort",sourceSortOptions.map(value=>[value,value]));
  choice(desk,"来源文献排序方向","paperDesc",directionOptions,{save:value=>write("paperDesc",value==="true")});
  const deskLayout=n(desk,"div");
  function changeLayout(change,redraw=false){
    const layout=readDeskLayout();
    change(layout);
    writing="deskLayout";
    try{saveDeskLayout(layout);}finally{writing=null;}
    if(redraw)renderDeskLayout();
  }
  function renderDeskLayout(){
    const layout=readDeskLayout();
    const focus=deskLayout.contains(doc.activeElement)?doc.activeElement.dataset.layoutControl:null;
    deskLayout.replaceChildren();
    const identify=(input,id)=>{input.dataset.layoutControl=id;return input;};
    const layoutToggle=(parent,label,id,value,change,disabled=false)=>{
      const input=identify(inputWB(row(parent,label),"checkbox",value,change),id);
      input.disabled=disabled;
      return input;
    };
    function layoutWidth(parent,label,id,value,min,max,change,optional=false){
      const input=identify(inputWB(row(parent,label),"number",value??"",raw=>change(numeric(input,raw,min,max,value,optional))),id);
      input.min=min;input.max=max;
      if(optional)input.placeholder="自动";
      return input;
    }
    function moveButtons(parent,items,index,apply,id){
      for(const [offset,symbol,label] of [[-1,"↑","上移"],[1,"↓","下移"]]){
        const button=identify(b(parent,symbol,()=>apply(reorderWB(items,index,index+offset))),id+offset);
        button.title=label;button.setAttribute("aria-label",label+" "+items[index]);
        button.disabled=index+offset<0||index+offset>=items.length;
      }
    }
    n(deskLayout,"h4","窗口布局");
    layoutToggle(deskLayout,"跟随选词","follow",!!layout.follow,value=>changeLayout(d=>d.follow=value));
    layoutToggle(deskLayout,"显示分类栏","hideL",!layout.hideL,value=>changeLayout(d=>d.hideL=!value));
    layoutToggle(deskLayout,"显示详情栏","hideR",!layout.hideR,value=>changeLayout(d=>d.hideR=!value));
    layoutWidth(deskLayout,"分类栏宽度（px）","left",layout.left,150,6000,value=>changeLayout(d=>d.left=value));
    layoutWidth(deskLayout,"列表宽度（px，留空自动）","mid",layout.mid,150,6000,value=>changeLayout(d=>d.mid=value),true);
    const view=selectWB(row(deskLayout,"列表视图"),[["cards","卡片"],["table","表格"]],layout.table?"table":"cards",
      value=>changeLayout(d=>d.table=value==="table"));
    identify(view,"table");
    n(deskLayout,"h4","搜索范围");
    for(const field of deskSearchFields)
      layoutToggle(deskLayout,field,"scope-"+field,layout.scope.includes(field),value=>changeLayout(d=>{
        d.scope=value?[...new Set([...d.scope,field])]:d.scope.filter(item=>item!==field);
      },true),layout.scope.length===1&&layout.scope.includes(field));
    n(deskLayout,"h4","表格显示列");
    hint(deskLayout,"勾选要显示的列。单词列始终显示。");
    for(const column of deskColumns)
      layoutToggle(deskLayout,column,"column-"+column,layout.cols.includes(column),value=>changeLayout(d=>{
        d.cols=value?[...new Set([...d.cols,column])]:d.cols.filter(item=>item!==column);
      },true),column==="单词");
    n(deskLayout,"h4","表格列顺序和宽度");
    for(const [index,column] of layout.cols.entries()){
      const wrap=lineWB(deskLayout);
      n(wrap,"span",column,"min-width:90px");
      moveButtons(wrap,layout.cols,index,next=>changeLayout(d=>d.cols=next,true),"col-order-"+column);
      layoutWidth(wrap,"宽度（px）","col-width-"+column,layout.widths[column]??(column==="单词"?168:125),
        column==="单词"?100:60,6000,value=>changeLayout(d=>d.widths[column]=value));
    }
    n(deskLayout,"h4","详情区块");
    for(const [index,item] of layout.order.entries()){
      const wrap=lineWB(deskLayout);
      moveButtons(wrap,layout.order,index,next=>changeLayout(d=>d.order=next,true),"detail-order-"+item);
      layoutToggle(wrap,item+"默认展开","fold-"+item,layout.fold[item]??item!=="词条信息",
        value=>changeLayout(d=>d.fold[item]=value));
    }
    n(deskLayout,"h4","分类栏展开状态");
    const groups=[["收藏时间","times",false],["来源文献","papers",true],
      ...catalog().groups.map(group=>[group.name,"group"+group.id,true]),["未分组","group",true]];
    for(const [label,key,initial] of groups)
      layoutToggle(deskLayout,label,"fold-"+key,layout.fold[key]??initial,value=>changeLayout(d=>d.fold[key]=value));
    b(lineWB(deskLayout),"恢复默认布局",()=>{
      if(!Services.prompt.confirm(win,"恢复默认布局","恢复栏位显示、栏宽、跟随选词、搜索范围、表格列和区块布局的默认值？"))return;
      changeLayout(layout=>Object.assign(layout,defaultDeskLayout()),true);
    });
    if(focus){
      const target=[...deskLayout.querySelectorAll("[data-layout-control]")].find(input=>input.dataset.layoutControl===focus&&!input.disabled);
      target?.focus({preventScroll:true});
    }
  }
  renderDeskLayout();
  watch("deskLayout",renderDeskLayout);

  const papers=section("文献查词");
  toggle(papers,"查词时自动获取释义","paperAutoLookup");
  hint(papers,"开启后通过 Translate for Zotero 查询单词或短语，优先使用已收藏的释义。");
  toggle(papers,"默认包含子分类","paperChildren");
  toggle(papers,"默认区分大小写","paperCase");
  const rulesBox=n(papers,"div");
  const showRules=()=>paperRuleEditor(rulesBox,readPaperRules(),r=>write("paperRules",JSON.stringify(r)),
    ()=>defaultPaperRules(true));
  showRules();
  watch("paperRules",showRules);
  const paperCount=inputWB(row(papers,"默认返回篇数（留空返回全部）"),"number",getPref("paperLimit"),raw=>{
    const valid=!paperCount.validity.badInput&&(!raw||Number.isSafeInteger(Number(raw))&&Number(raw)>0);
    if(valid)write("paperLimit",raw);
    else paperCount.value=getPref("paperLimit");
  });
  paperCount.min=1;
  paperCount.placeholder="全部";
  watch("paperLimit",()=>{paperCount.value=getPref("paperLimit");});
  const review=section("复习与导出");
  toggle(review,vt("hideMeaning"),"vocabulary.hideMeaning");
  choice(review,"侧栏默认导出范围","exportScope",[["filtered","当前筛选结果"],["all","全部生词"]]);
  const reviewActions=lineWB(review);
  b(reviewActions,"重新开始全部生词复习",()=>{
    if(Services.prompt.confirm(win,"重新开始复习","重新开始全部生词的本轮复习？"))
      openDesk(undefined,true);
  });
  b(reviewActions,"导出全部 Anki 卡片",()=>saveVocabularyAnki(doc,getVocabularyStore().snapshot()));

  const ai=section("AI 词形补全");
  const disposeProfiles=renderAIProfiles(ai,{row,hint,write,watch});
  n(ai,"h4","补全选项");
  const autoForms=toggle(ai,"收藏新词后自动补全词形","aiAutoForms");
  const autoRename=toggle(ai,"原形不同时自动改为原形并重新查词","aiAutoRename");
  autoRename.parentNode.style.paddingLeft="20px";
  const updateAutoRename=()=>{autoRename.disabled=!getPref("aiAutoForms");};
  autoForms.addEventListener("change",updateAutoRename);
  watch("aiAutoForms",updateAutoRename);
  updateAutoRename();
  toggle(ai,"发送词条释义作为上下文","aiIncludeMeaning");
  number(ai,"并发请求数（1–4）","aiConcurrency",1,4).addEventListener("change",pumpAIJobs);
  const help=n(ai,"details",null,"margin-top:16px");
  n(help,"summary","使用说明及隐私提示","cursor:pointer;font-size:13px;color:GrayText");
  hint(help,"手动补全优先。点击等待中的按钮可取消排队。");
  hint(help,"自动补全会在新词收藏后直接追加 AI 结果。自动更换只处理刚收藏的新词，已有词条和已存在的原形词条照常保留。");
  hint(help,"使用兼容 Chat Completions 的接口。Key 按配置和地址保存在本机密码管理器，复制配置不会复制 Key。测试连接使用固定文本。");
  const trash=section("回收站");
  const trashCount=n(trash,"p");
  const trashStore=getVocabularyStore();
  const refreshTrash=()=>{trashCount.textContent="回收站中有 "+(trashStore.snapshot().trash?.length??0)+" 个词条";};
  refreshTrash();
  b(lineWB(trash),"打开回收站",()=>openVocabularyTrash(doc,trashStore));
  const backups=section("数据与备份");
  toggle(backups,"自动备份词库","backupEnabled");
  number(backups,"备份间隔（天）","backupDays",1,30);
  number(backups,"自动备份保留份数","backupKeep",1,30);
  hint(backups,"到期后首次修改前备份。手动备份和恢复前副本单独保留。备份仅包含本地词库，不含 API Key 或插件设置。");
  const warning=n(backups,"small");
  const updateWarning=()=>{warning.textContent=trashStore.backupError?"自动备份失败，请检查磁盘空间和目录权限。":"";};
  updateWarning();
  const bar=lineWB(backups),message=n(backups,"small"),history=n(backups,"div");
  async function refreshCopies(){
    const names=await trashStore.listBackups();
    history.replaceChildren();
    for(const name of names){
      const [kind,time]=name.split("-");
      const labels={auto:"自动",manual:"手动",before:"恢复前",damaged:"损坏原件"};
      const label=name===".bak"?"上一次保存前":labels[kind]+" · "+new Date(Number(time)).toLocaleString();
      const item=row(history,label);
      if(kind!=="damaged")b(item,"恢复",()=>operate(async()=>{
        const ok=await trashStore.restore(name,data=>Services.prompt.confirm(win,"恢复词库",
          label+"，共 "+data.entries.length+" 个词条。请先结束编辑。将备份当前文件并替换整个词库，是否继续？"));
        return ok?"恢复成功，请重新打开正在编辑的词条。":"已取消恢复";
      }));
    }
  }
  let managing=false;
  async function operate(action){
    if(managing)return;
    managing=true;
    try{message.textContent=await action();await refreshCopies();}
    catch(error){message.textContent="操作失败，请检查文件完整性与磁盘权限。"+error.message;}
    finally{managing=false;}
  }
  b(bar,"立即备份",()=>operate(async()=>{await trashStore.backup();return "备份已保存并校验。";}));
  b(bar,"打开词库目录",()=>Zotero.launchFile(Zotero.DataDirectory.dir));
  b(bar,"刷新列表",()=>operate(async()=>""));
  refreshCopies().catch(error=>message.textContent=error.message);
  let groupSignature=JSON.stringify(trashStore.snapshot().groups??[]);
  const unsubscribeTrash=trashStore.subscribe(()=>{
    refreshTrash();
    updateWarning();
    const next=JSON.stringify(trashStore.snapshot().groups??[]);
    if(next!==groupSignature){
      groupSignature=next;
      renderDeskLayout();
    }
  });
  const unsubscribePrefs=observeWordbookPrefs([...bindings.keys()],key=>{
    if(writing!==key)for(const update of bindings.get(key))update();
  });
  const detachObserver=new win.MutationObserver(()=>{if(!root.isConnected)dispose();});
  function dispose(){
    if(!active)return;
    active=false;
    disposeProfiles();
    detachObserver.disconnect();
    unsubscribeTrash();
    unsubscribePrefs();
    win.removeEventListener("unload",dispose);
    preferencePages.delete(root);
  }
  active=true;
  detachObserver.observe(doc.documentElement,{childList:true,subtree:true});
  win.addEventListener("unload",dispose,{once:true});
  preferencePages.set(root,dispose);
}

function renderAIProfiles(ai,{row,hint,write,watch}){
  const n=nodeWB,b=btnWB,doc=ai.ownerDocument,win=doc.defaultView;
  const profilesPanel=n(ai,"div");
  let closeProfileMenu,closeProfileEditor;
  function profileMenu(anchor,commands){
    if(anchor.getAttribute("aria-expanded")==="true")return closeProfileMenu?.();
    closeProfileMenu?.();
    const menu=n(doc.body||doc.documentElement,"div",null,"position:fixed;z-index:2147483646;display:grid;padding:5px;border:1px solid #8884;border-radius:9px;background:Canvas;color:CanvasText;box-shadow:0 6px 22px #0002;overflow:auto;max-height:90vh;min-width:155px");
    menu.setAttribute("role","menu");
    anchor.setAttribute("aria-expanded","true");
    function outside(e){if(!menu.contains(e.target)&&!anchor.contains(e.target))close();}
    function close(){
      menu.remove();
      anchor.setAttribute("aria-expanded","false");
      doc.removeEventListener("pointerdown",outside,true);
      doc.removeEventListener("focusin",outside);
      win.removeEventListener("blur",close);
      win.removeEventListener("resize",close);
      closeProfileMenu=null;
    }
    closeProfileMenu=close;
    for(const [label,run] of commands){
      const button=b(menu,label,()=>{close();return run();});
      button.setAttribute("role","menuitem");
      Object.assign(button.style,{textAlign:"start",border:"0",background:"transparent",padding:"7px 12px"});
      if(label==="删除配置")button.style.color="var(--accent-red,#d33)";
      button.onmouseenter=()=>button.style.background="#8882";
      button.onmouseleave=()=>button.style.background="transparent";
    }
    menu.onkeydown=e=>{
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();anchor.focus();return;}
      const buttons=Array.from(menu.children);
      const index=wbMenuIndex(e.key,buttons.length,buttons.indexOf(doc.activeElement));
      if(index!==undefined){e.preventDefault();buttons[index].focus();}
    };
    const r=anchor.getBoundingClientRect();
    menu.style.left=Math.max(4,r.right-menu.offsetWidth)+"px";
    menu.style.top=Math.max(4,r.bottom+menu.offsetHeight+8>win.innerHeight?r.top-menu.offsetHeight-4:r.bottom+4)+"px";
    doc.addEventListener("pointerdown",outside,true);
    doc.addEventListener("focusin",outside);
    win.addEventListener("blur",close);
    win.addEventListener("resize",close);
    menu.firstElementChild.focus({preventScroll:true});
  }
  function renderProfiles(){
    closeProfileMenu?.();
    profilesPanel.replaceChildren();
    const data=aiProfiles(),items=data.items;
    function commit(){
      write("aiProfiles",JSON.stringify(data));
      renderProfiles();
    }
    function edit(original,copy=false){
      closeProfileEditor?.();
      const existing=original&&!copy;
      const {body:form,close}=layer(doc,copy?"复制配置":existing?"编辑配置":"添加配置");
      closeProfileEditor=close;
      close.after=()=>{closeProfileEditor=null;};
      form.className="zvb-prefs";
      form.style.display="block";
      const id=existing?original.id:win.crypto.randomUUID();
      const name=inputWB(row(form,"配置名称"),"text",(original?.name||"")+(copy?" 副本":""));
      const address=inputWB(row(form,"API 地址"),"url",original?.endpoint);
      address.placeholder="https://api.example.com/v1";
      const model=inputWB(row(form,"模型"),"text",original?.model);
      const key=inputWB(row(form,"API Key"),"password","");
      for(const input of [name,address,model,key])Object.assign(input.style,{width:"58%",minWidth:"0"});
      key.autocomplete="off";
      key.placeholder=existing&&id==="glm-flash"?"填写自己的 Key，已保存可留空":existing?"留空沿用同地址的 Key":"单独填写 Key";
      name.maxLength=100;model.maxLength=256;
      const actions=lineWB(form),status=n(form,"small");
      status.setAttribute("role","status");
      const old=existing&&original.endpoint?aiEndpointURL(original.endpoint):null;
      function action(label,fn){
        b(actions,label,async()=>{
          const inputs=form.querySelectorAll("input,button");
          for(const el of inputs)el.disabled=true;
          status.textContent="处理中…";
          try{status.textContent=await fn()||"";}
          catch(error){status.textContent=error.message;}
          finally{for(const el of inputs)el.disabled=false;}
        });
      }
      action("保存配置",async()=>{
        const endpoint=aiEndpointURL(address.value);
        const entry={id,name:name.value.trim(),endpoint,model:model.value.trim()};
        if(!entry.name||!entry.model)return "请填写配置名称和模型。";
        if(items.some(p=>p.id!==id&&p.name===entry.name))return "配置名称已存在。";
        if(old&&old!==endpoint&&!Services.prompt.confirm(win,"更改地址","将清除旧地址的 Key。新地址需要重新填写 Key，继续吗？"))return "未保存";
        if(key.value.trim())await saveAIKey(endpoint,key.value.trim(),id);
        if(old&&old!==endpoint)await saveAIKey(old,"",id);
        if(existing)Object.assign(original,entry);
        else items.push(entry);
        if(!data.manual)data.manual=id;
        if(!data.auto)data.auto=id;
        commit();
        close();
      });
      action("测试连接",async()=>{
        await requestWordbookAI(win,{id,endpoint:aiEndpointURL(address.value),model:model.value,key:key.value.trim(),
          messages:[{role:"user",content:"Reply with OK."}]});
        return "连接测试成功。";
      });
      if(old)action("清除 Key",async()=>{
        if(!Services.prompt.confirm(win,"清除 Key","清除该配置已保存的 Key？"))return;
        await saveAIKey(old,"",id);
        key.value="";
        return "已清除 Key。";
      });
      b(actions,"取消",close);
      hint(form,"复制配置时需重新填写 Key。测试连接会发送固定文本。");
      name.focus();
    }
    const head=lineWB(profilesPanel);
    n(head,"strong","API 配置","flex:1");
    b(head,"＋ 添加",()=>edit());
    const list=n(profilesPanel,"div",null,"border:1px solid #8884;border-radius:10px;overflow:hidden;margin:8px 0 18px");
    if(!items.length)n(list,"small","暂无配置，点击上方「添加」开始。","padding:8px");
    const status=n(profilesPanel,"small");
    status.setAttribute("role","status");
    function setDefault(key,id){data[key]=id;commit();}
    async function testProfile(p){
      status.textContent="正在测试「"+p.name+"」…";
      try{
        await requestWordbookAI(win,{id:p.id,model:p.model,endpoint:aiEndpointURL(p.endpoint),
          messages:[{role:"user",content:"Reply with OK."}]});
        status.textContent="「"+p.name+"」连接成功";
      }catch(error){status.textContent=p.name+" · "+error.message;}
    }
    let dragged;
    function move(from,to){
      if(from===to||from==null)return;
      data.items=reorderWB(items,from,to);
      commit();
    }
    items.forEach((p,i)=>{
      const bar=n(list,"div",null,"display:flex;align-items:center;gap:8px;min-height:68px;padding:12px 10px;"+(i?"border-top:1px solid #8883":""));
      const grip=n(bar,"span","⠿","color:GrayText;cursor:grab;user-select:none;font-size:18px");
      grip.title="拖动排序，也可聚焦后按上下方向键";
      grip.tabIndex=0;
      grip.draggable=true;
      grip.ondragstart=e=>{dragged=i;e.dataTransfer.setData("text/plain",p.name);};
      grip.ondragend=()=>{dragged=null;for(const el of list.children)el.style.background="";};
      grip.onkeydown=e=>{
        if(!["ArrowDown","ArrowUp"].includes(e.key))return;
        e.preventDefault();
        const next=i+(e.key==="ArrowDown"?1:-1);
        if(items[next]){move(i,next);profilesPanel.querySelectorAll("[draggable=true]")[next]?.focus();}
      };
      bar.ondragover=e=>{if(dragged!=null){e.preventDefault();bar.style.background="#3974db18";}};
      bar.ondragleave=()=>{bar.style.background="";};
      bar.ondrop=e=>{e.preventDefault();bar.style.background="";move(dragged,i);};
      const main=b(bar,"",()=>edit(p));
      Object.assign(main.style,{flex:"1",minWidth:"0",textAlign:"start",background:"transparent",border:"0",padding:"0",height:"auto",maxHeight:"none",lineHeight:"1.4",display:"block",overflowWrap:"anywhere",whiteSpace:"normal"});
      n(main,"strong",p.name,"display:block;font-size:15px;font-weight:600");
      n(main,"span",p.model||"点击设置 API 和模型","display:block;color:GrayText;font-size:13px;margin-top:4px");
      for(const [key,text,color,bg] of [["manual","手动","#2361cc","#e2edff"],["auto","自动","#147147","#ddf5e9"]]){
        if(data[key]===p.id)n(bar,"span",text,"font-size:12px;white-space:nowrap;border-radius:5px;padding:2px 6px;color:"+color+";background:"+bg);
      }
      const more=b(bar,"⋯",showActions);
      bar.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();showActions();};
      function showActions(){profileMenu(more,[
        ["编辑配置",()=>edit(p)],["测试连接",()=>testProfile(p)],["复制配置",()=>edit(p,true)],
        [(data.manual===p.id?"✓ ":"")+"设为手动默认",()=>setDefault("manual",p.id)],[(data.auto===p.id?"✓ ":"")+"设为自动默认",()=>setDefault("auto",p.id)],
        ["删除配置",remove]
      ]);}
      more.title=p.name+" · 更多操作";
      more.setAttribute("aria-haspopup","menu");
      async function remove(){
        if(!Services.prompt.confirm(win,"删除配置","删除「"+p.name+"」和对应 Key？历史结果保留，默认配置将顺延至首项。"))return;
        if(p.endpoint)await saveAIKey(aiEndpointURL(p.endpoint),"",p.id);
        items.splice(i,1);
        for(const field of ["manual","auto"])if(data[field]===p.id)data[field]=items[0]?.id||"";
        commit();
      }
    });

  }
  renderProfiles();
  watch("aiProfiles",renderProfiles);
  return ()=>{closeProfileMenu?.();closeProfileEditor?.();};
}
