  function splitter(prop,defaultWidth){
    const bar=n(main,"div");bar.className="gutter";
    bar.ondblclick=()=>{prefs[prop]=defaultWidth;layout();save();};
    bar.onpointerdown=e=>{
      const start=e.clientX,size=prop==="mid"?middle.getBoundingClientRect().width:navPanel.getBoundingClientRect().width;
      bar.setPointerCapture(e.pointerId);
      bar.onpointermove=a=>{prefs[prop]=Math.max(150,Math.min(w.innerWidth*.65,size+a.clientX-start));layout();};
      bar.onlostpointercapture=()=>{bar.onpointermove=null;save();};
    };
    return bar;
  }
  const g1=splitter("left",215);
  const middle=n(main,"section",null,"display:flex;flex-direction:column;min-width:0");
  const g2=splitter("mid",null);
  const detail=n(main,"article",null,"flex:1;min-width:0;overflow:auto;padding:15px 22px;overflow-wrap:anywhere");
  const footer=n(root,"div",null,"border-top:1px solid var(--line);padding:6px 14px;font-size:12px;color:var(--sub)");
  function layout(){
    const left=prefs.hideL?0:Math.min(prefs.left,w.innerWidth*.27);
    navPanel.hidden=g1.hidden=!!prefs.hideL;navPanel.style.width=left+"px";
    detail.hidden=g2.hidden=!!prefs.hideR;
    for(const {button,key,label} of panelToggles){
      const visible=!prefs[key];
      button.setAttribute("aria-expanded",String(visible));
      button.title=(visible?"隐藏":"显示")+label;
    }
    const available=w.innerWidth-left;
    middle.style.flex=prefs.hideR?"1":"0 0 "+Math.min(prefs.mid??available*.56,available*.65)+"px";
  }

  const adapter={doc,search:{},back(){reset();mode=this.tagFilter.include[0];render();}};
  function showReview(restart=false){
    const {body,close}=layer(doc,"单词本复习",true);
    const book=new VocabularyNotebook(doc,store,actions,{showSettings:false});
    body.classList.add("zvb-desk-review");
    body.style.height="min(620px,72vh)";
    n(body,"style",/*css:deskReview*/);
    body.append(book.root);
    close.after=()=>book.destroy();book.all=true;book.filter="all";book.startReview(undefined,restart);
  }
  const review=b(toolbar,"开始复习",()=>showReview());
  review.className="desk-primary";
  review.style.cssText="";
  let closeReviewMenu;
  review.addEventListener("contextmenu",event=>{
    event.preventDefault();
    event.stopPropagation();
    menu?.remove();
    closeReviewMenu?.();
    const label="重新开始复习全部生词";
    const restart=()=>{
      if(Services.prompt.confirm(w,label,"重新开始全部生词的本轮复习？"))
        showReview(true);
    };
    closeReviewMenu=openVocabularyContextMenu(doc,review,[{id:"restart-review",label,run:restart}],
      {x:event.screenX,y:event.screenY},()=>{
        const close=closeReviewMenu;
        closeReviewMenu=undefined;
        close?.();
      });
    if(closeReviewMenu)return;
    menu=n(root,"div",null,"position:fixed;z-index:30;background:Canvas;border:1px solid var(--line);border-radius:8px;padding:5px;box-shadow:0 6px 25px #0003");
    const popup=menu;
    const item=b(popup,label,()=>{popup.remove();restart();});
    const anchor=review.getBoundingClientRect();
    const point=event.clientX||event.clientY;
    popup.style.left=Math.max(0,Math.min(point?event.clientX:anchor.left,w.innerWidth-popup.offsetWidth))+"px";
    popup.style.top=Math.max(0,Math.min(point?event.clientY:anchor.bottom,w.innerHeight-popup.offsetHeight))+"px";
    item.focus();
  });
  const settings=b(toolbar,"",()=>Zotero.Utilities.Internal.openPreferences("zvb-settings"));
  settings.className="desk-settings";
  settings.style.marginInlineStart="auto";
  settings.append(icon(doc,"gear"));settings.title="设置";settings.setAttribute("aria-label","设置");
  const tools=n(middle,"div",null,"padding:10px;border-bottom:1px solid var(--line)");
  const searchRow=n(tools,"div");searchRow.className="desk-search";
  const panelToggles=[];
  function addPanelToggle(key,label,glyph,panel){
    const button=b(searchRow,"",()=>{prefs[key]=!prefs[key];layout();save();});
    button.className="desk-panel-toggle";
    button.style.cssText="";
    button.setAttribute("aria-label",label);
    button.setAttribute("aria-controls",panel.id);
    button.append(icon(doc,glyph));
    panelToggles.push({button,key,label});
  }
  navPanel.id="desk-category-pane";
  detail.id="desk-detail-pane";
  addPanelToggle("hideL","分类栏","panelLeft",navPanel);
  const search=inputWB(searchRow,"search","");
  search.placeholder="搜索单词、释义、词形、笔记…";
  search.setAttribute("aria-label","搜索单词、释义、词形、笔记");
  addPanelToggle("hideR","详情栏","panelRight",detail);
  layout();w.addEventListener("resize",layout);
  search.oninput=()=>{limit=100;chosen.clear();render();};
  tools.className="desk-tools";
  const controls=line(tools);controls.className="desk-controls";
  const filters=b(controls,"筛选",filterDialog);
  const sortBox=sel(controls,names.map(x=>[x,x]),sort,v=>{sort=v;desc=v.includes("时间");render();});
  function showDirection(button,descending){
    button.textContent=descending?"↓":"↑";
    const label=descending?"当前倒序，点击切换为正序":"当前正序，点击切换为倒序";
    button.title=label;
    button.setAttribute("aria-label",label);
  }
  const direction=b(controls,"",()=>{desc=!desc;render();});
  const view=b(controls,"表格",()=>{prefs.table=!prefs.table;save();render();});
  view.style.marginInlineStart="auto";
  const columns=b(controls,"列",columnDialog);
  b(controls,"重置",()=>{reset();render();});
  const list=n(middle,"div",null,"flex:1;overflow:auto");list.tabIndex=0;
  list.onscroll=()=>{if(limit<rows.length&&list.scrollTop+list.clientHeight>=list.scrollHeight-60){limit+=100;drawRows();}};
