  function reset(){mode="全部单词";filter={};search.value="";chosen.clear();limit=100;}
  function select(id){flush();reset();chosen.add(id);anchor=id;prefs.hideR=false;layout();render();
    const index=rows.findIndex(entry=>entry.id===id);
    if(index>=limit){limit=index+1;drawRows();}
    list.querySelector(".active")?.scrollIntoView({block:"nearest"});}
  function go(value){flush();mode=value;chosen.clear();limit=100;list.scrollTop=0;render();}
  function fold(parent,name,key,initial=true){
    const item=n(parent,"details");item.open=prefs.fold[key]??initial;
    n(item,"summary",name);
    item.ontoggle=()=>{
      if(item.isConnected&&item.open!==(prefs.fold[key]??initial)){
        prefs.fold[key]=item.open;
        save();
      }
    };
    return item;
  }
  function navigator(){
    const top=nav.scrollTop;nav.replaceChildren();
    const all=data.entries;
    function option(parent,label,value,test,color){
      const a=b(parent,"",()=>go(value));a.className="nav"+(mode===value?" active":"");
      if(color)n(a,"span","●","color:"+color);
      n(a,"span",label,"flex:1;white-space:nowrap;text-overflow:ellipsis;overflow:hidden").title=label;
      n(a,"small",all.filter(test).length);
      if(mode===value)rows=rows.filter(test);
      return a;
    }
    n(nav,"div","词库").className="desk-nav-head";
    for(const [label,test] of [["全部单词",()=>true],["学习中",e=>!e.mastered],["已掌握",e=>e.mastered],["未添加标签",e=>!ids(e).length]])option(nav,label,label,test);
    option(nav,"待改原形",baseQueue,entry=>!!distinctVocabularyBaseForm(entry));
    const title=n(nav,"div");title.className="desk-nav-head";
    n(title,"span","标签");b(title,"管理标签",()=>manageTags(doc,null,adapter));
    for(const g of groupList(data)){
      const tags=data.tags.filter(t=>t.group===g.id);
      if(!tags.length&&!g.id&&!data.tags.length)continue;
      const group=fold(nav,g.name,"group"+g.id);
      const dropTag=(node,before)=>{
        node.ondragover=e=>{if(drag?.tag||drag?.words&&before)e.preventDefault();};
        node.ondrop=e=>{
          e.preventDefault();
          if(drag?.words&&before)return applyTags(drag.words,"add",before);
          const tag=drag?.tag;
          if(tag)mutateTags(d=>{
            const i=d.tags.findIndex(t=>t.id===tag);if(i<0)return;
            d.tags[i].group=g.id;
            if(before)d.tags=reorderWB(d.tags,i,d.tags.findIndex(t=>t.id===before));
          }).catch(report);
        };
      };
      dropTag(group.firstChild);
      group.firstChild.oncontextmenu=e=>{e.preventDefault();manageTags(doc,null,adapter);};
      option(group,"组内全部","g"+g.id,e=>tags.some(t=>ids(e).includes(t.id)));
      for(const t of tags){
        const a=option(group,t.name,t.id,e=>ids(e).includes(t.id),t.color);
        a.oncontextmenu=e=>{e.preventDefault();manageTags(doc,t.id,adapter);};
        a.draggable=true;
        a.ondragstart=e=>{drag={tag:t.id};e.dataTransfer.setData("text/plain",t.name);};
        dropTag(a,t.id);
      }
    }
    n(nav,"div","来源").className="desk-nav-head";
    const times=fold(nav,"收藏时间","times",false);
    for(const [label,days] of [["今天",1],["昨天",2],["最近 7 天",7],["最近 30 天",30]]){
      const d=new Date();d.setHours(0,0,0,0);const today=+d;d.setDate(d.getDate()-days+1);
      option(times,label,label,e=>e.createdAt>=+d&&(label!=="昨天"||e.createdAt<today));
    }
    const papers=fold(nav,"来源文献","papers");
    const q=inputWB(papers,"search",paperQ);q.placeholder="标题、作者、年份";q.style.width="100%";
    const opts=sourceSortOptions;
    const paperSortRow=n(papers,"div",null,"display:flex;align-items:center;gap:5px;margin-top:5px");
    const paperSelect=sel(paperSortRow,opts.map(x=>[x,x]),paperSort,v=>{
      paperSort=v;
      paperDesc=v!=="标题";
      render();
    });
    paperSelect.style.flex="1";
    paperSelect.style.minWidth="0";
    paperSelect.setAttribute("aria-label","来源文献排序");
    const paperDirection=b(paperSortRow,"",()=>{paperDesc=!paperDesc;render();});
    showDirection(paperDirection,paperDesc);
    const map=new Map();
    for(const e of all)for(const s of e.sources){
      const k=key(s);
      if(!map.has(k)){
        const a=Zotero.Items.getByLibraryAndKey(s.libraryID,s.attachmentKey),p=a?.parentID?Zotero.Items.get(a.parentID):a;
        map.set(k,{s,k,count:new Set(),time:0,text:[s.title,p?.getField?.("firstCreator"),p?.getField?.("date")].filter(Boolean).join(" ")});
      }
      const m=map.get(k);m.count.add(e.id);m.time=Math.max(m.time,e.createdAt);
    }
    const comparePapers=(a,b)=>{
      const order=paperSort===opts[0]?a.time-b.time:paperSort===opts[1]?a.count.size-b.count.size:a.text.localeCompare(b.text);
      return paperDesc?-order:order;
    };
    for(const p of [...map.values()].sort(comparePapers)){
      const a=option(papers,p.s.title,p.k,e=>e.sources.some(s=>key(s)===p.k));
      a.title=p.text;a.dataset.query=wbKey(p.text);

      a.addEventListener("click",e=>{
        if(mode===p.k&&Date.now()-paperClick<500){e.stopImmediatePropagation();actions.open(p.s).catch(report);}paperClick=Date.now();
      },true);
      a.title+=" · 双击打开";
      if(mode===p.k){
        const done=rows.filter(e=>e.mastered).length;
        n(papers,"small","已掌握 "+done+" / "+rows.length+" · "+Math.round(100*done/rows.length)+"%");
      }
    }
    q.oninput=()=>{paperQ=q.value;for(const a of papers.querySelectorAll("[data-query]"))a.hidden=!a.dataset.query.includes(wbKey(paperQ));};q.oninput();
    trashCount.textContent=String(data.trash?.length??0);
    nav.scrollTop=top;
  }
  function filterDialog(){
    const {body,close}=layer(doc,"筛选与搜索范围");
    body.className="zvb-tag-filter zvb-desk-filter";
    const f={...filter},scope=new Set(prefs.scope),inc=new Set(f.include),exc=new Set(f.exclude);
    const toggle=(s,k,v)=>v?s.add(k):s.delete(k);
    const searchSettings=n(body,"div");searchSettings.className="ztf-top";
    n(searchSettings,"div","搜索范围").className="ztf-heading";
    const scopesBox=line(searchSettings);scopesBox.className="ztf-checks";
    for(const k of scopes)check(scopesBox,k,scope.has(k),v=>toggle(scope,k,v));
    n(body,"div","标签筛选").className="ztf-heading";
    const flags=line(body);flags.className="ztf-checks";
    check(flags,"匹配任一标签（默认全部）",f.any,v=>f.any=v);
    check(flags,"仅首位",f.first,v=>f.first=v);
    const tags=n(body,"div");tags.className="ztf-tag-list";
    appendTagFilterGroups(tags,data,inc,exc);
    if(!tags.childElementCount)n(tags,"p","还没有标签");
    n(body,"div","词条条件").className="ztf-heading";
    const filled=["全部","已填写","未填写"];
    const conditions=[
      ["state","状态",["全部","学习中","已掌握"]],
      ["meaning","释义",filled],
      ["forms","词形",filled],
      ["note","笔记",filled],
      ["time","收藏时间",["不限","今天","昨天","最近 7 天","最近 30 天"]]
    ];
    for(const [key,label,values] of conditions){
      const row=n(body,"div");
      row.className=key==="time"?"ztf-condition ztf-condition-time":"ztf-condition ztf-row";
      n(row,"span",label);
      appendFilterChoices(row,label,values.map((text,index)=>[index,text]),f[key]??0,value=>f[key]=value);
    }
    const footer=n(body,"div");footer.className="ztf-bottom";
    b(footer,"清除筛选",()=>{filter={};close();render();}).className="ztf-clear";
    const apply=b(footer,"应用",()=>{filter={...f,include:[...inc],exclude:[...exc]};prefs.scope=scope.size?[...scope]:scopes;save();close();chosen.clear();render();});
    apply.className="ztf-apply";
    apply.style.cssText="margin-inline-start:auto";
  }
  function columnDialog(){
    const {body}=layer(doc,"显示列 · 拖动表头调整顺序");
    for(const k of names)check(line(body),k,prefs.cols.includes(k),v=>{prefs.cols=v?[...prefs.cols,k]:prefs.cols.filter(x=>x!==k);save();drawRows();}).disabled=k==="单词";
  }
