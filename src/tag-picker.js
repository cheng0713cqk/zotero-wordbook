function reorderWB(a,from,to){
  const b=[...a];if(from>=0&&to>=0&&from<b.length&&to<b.length)b.splice(to,0,b.splice(from,1)[0]);return b;
}
function draggableWB(n,id,drop){
  n.draggable=true;n.style.cursor="grab";
  n.addEventListener("dragstart",e=>{e.stopPropagation();e.dataTransfer.setData("text/plain",id);});
  n.addEventListener("dragover",e=>{e.preventDefault();n.style.outline="2px solid #4285f4";});
  n.addEventListener("dragleave",()=>n.style.outline="");
  n.addEventListener("drop",e=>{e.preventDefault();e.stopPropagation();n.style.outline="";const x=e.dataTransfer.getData("text/plain");if(x&&x!==id)drop(x);});
}
function groupList(d){return [...d.groups,{id:"",name:"未分组"}];}
function uniqueName(arr,name,id){
  return !!name.trim()&&!arr.some(x=>x.id!==id&&wbKey(x.name)===wbKey(name));
}
function tagDialogLayer(doc,title,className,wide=false){
  const dialog=layer(doc,title,wide);
  const style=el(doc,"style");
  style.textContent=tagDialogCSS;
  dialog.body.before(style);
  dialog.body.className=className;
  return dialog;
}

function manageTags(doc,current,book,after){
  const mk=(p,tag,cls,text)=>{const n=el(doc,tag,cls,text);p.append(n);return n;};
  const {body,close}=tagDialogLayer(doc,"标签管理","zvb-tag-manager",true);
  close.after=after;
  const layout=el(doc,"div","ztm-layout");
  const left=el(doc,"div","ztm-left");
  const right=el(doc,"div","ztm-right");
  layout.append(left,right);body.append(layout);
  let search="",empty=false;
  function render(id=current,isGroup=false){
    current=id;
    const d=catalog(),arr=isGroup?d.groups:d.tags,old=arr.find(x=>x.id===id);
    const obj=old?{...old}:{id:wbId(),name:"",group:"",...standard(palette[d.tags.length%palette.length])};
    left.replaceChildren();right.replaceChildren();
    const top=el(doc,"div","ztm-top");
    const newTag=btnWB(top,"＋ 标签",()=>render(null));
    const newGroup=btnWB(top,"＋ 标签组",()=>render(null,true));
    newTag.classList.add("ztm-primary");newGroup.classList.add("ztm-secondary");
    const q=el(doc,"input","ztm-search");q.type="search";q.placeholder="搜索标签";q.value=search;
    const check=checkWB(el(doc,"div","ztm-check"),"仅空标签",empty,v=>{empty=v;list();});
    const tree=el(doc,"div","ztm-tree");
    left.append(top,q,check,tree);
    const counts=new Map();
    for(const e of d.entries)for(const t of e.tagIds||[])counts.set(t,(counts.get(t)||0)+1);
    q.oninput=()=>{search=q.value;list();};
    function list(){
      tree.replaceChildren();
      for(const g of groupList(d)){
        const section=el(doc,"details","ztm-group");section.open=true;tree.append(section);
        const h=el(doc,"summary","ztm-group-title");
        mk(h,"span","",g.name);
        if(g.id)btnWB(h,"编辑",()=>render(g.id,true)).classList.add("ztm-group-edit");
        section.append(h);
        draggableWB(h,"group:"+g.id,async x=>{
          if(x.startsWith("group:")&&g.id)await mutateTags(data=>{data.groups=reorderWB(data.groups,data.groups.findIndex(t=>t.id===x.slice(6)),data.groups.findIndex(t=>t.id===g.id));});
          else await mutateTags(data=>{const t=data.tags.find(t=>t.id===x);if(t)t.group=g.id;});
          render(id,isGroup);
        });
        for(const tag of d.tags.filter(t=>t.group===g.id&&(!empty||!counts.has(t.id))&&wbKey(t.name).includes(wbKey(search)))){
          const b=btnWB(section,"",()=>render(tag.id));
          b.className="ztm-tag"+(tag.id===id?" on":"");
          b.style.setProperty("--ztm-color",tag.color);
          b.append(el(doc,"span","ztm-dot"));
          b.append(el(doc,"span","ztm-name",tag.name));
          b.append(el(doc,"span","ztm-sep","  ·  "));
          b.append(el(doc,"span","ztm-count",String(counts.get(tag.id)||0)));
          b.title=stylesWB[tag.style]+" "+(tag.description||"");
          draggableWB(b,tag.id,async x=>{
            await mutateTags(data=>{const i=data.tags.findIndex(t=>t.id===x);if(i<0)return;data.tags[i].group=g.id;data.tags=reorderWB(data.tags,i,data.tags.findIndex(t=>t.id===tag.id));});
            render(id,isGroup);
          });
        }
      }
    }
    list();
    const head=el(doc,"div","ztm-head");
    mk(head,"strong","ztm-title",(old?"编辑":"新建")+(isGroup?"标签组":"标签"));
    if(old){const back=el(doc,"span","ztm-back","← 返回新建");back.tabIndex=0;back.onclick=back.onkeydown=e=>{if(e.type==="keydown"&&e.key!=="Enter")return;render(null);};head.append(back);}
    right.append(head);
    const basic=el(doc,"div","ztm-section");
    mk(basic,"span","ztm-label","基本信息");
    const name=el(doc,"input","ztm-input");name.type="text";name.placeholder="名称";name.value=obj.name;
    basic.append(name);
    if(!isGroup)selectWB(basic,groupList(d).map(g=>[g.id,g.name]),obj.group,v=>obj.group=v);
    right.append(basic);
    if(!isGroup){
      const styleBox=el(doc,"div","ztm-section ztm-style");
      mk(styleBox,"span","ztm-label","高亮样式");
      styleEditor(styleBox,obj,()=>{});
      right.append(styleBox);
      const descBox=el(doc,"div","ztm-section");
      mk(descBox,"span","ztm-label","标签描述（可选）");
      const desc=el(doc,"input","ztm-input");desc.type="text";desc.placeholder="标签描述（可选）";desc.value=obj.description||"";
      desc.oninput=()=>obj.description=desc.value;
      descBox.append(desc);right.append(descBox);
    }
    const error=el(doc,"div","ztm-error");right.append(error);
    if(old){
      const count=counts.get(id)||0;
      const extra=el(doc,"div","ztm-extra");
      btnWB(extra,"删除",async()=>{
        if(!Services.prompt.confirm(null,"删除"+obj.name,isGroup?"组内标签将移至未分组。":"将从 "+count+" 个单词移除此标签，保留单词。"))return;
        await mutateTags(data=>{
          if(isGroup){data.groups=data.groups.filter(g=>g.id!==id);for(const t of data.tags)if(t.group===id)t.group="";}
          else retireTag(data,id);
        });render(null);
      }).classList.add("ztm-danger");
      if(!isGroup){
        if(book)btnWB(extra,"查看关联单词",()=>{close();showTag(book,id);});
        const details=nodeWB(extra,"details");nodeWB(details,"summary","关联单词 · "+count);
        nodeWB(details,"div",d.entries.filter(e=>e.tagIds?.includes(id)).map(e=>e.word).join("、"),"max-height:110px;overflow:auto");
        if(d.tags.length>1){
          const row=el(doc,"div","ztm-extra-row"),target=selectWB(row,d.tags.filter(t=>t.id!==id).map(t=>[t.id,t.name]),d.tags.find(t=>t.id!==id).id);
          btnWB(row,"合并到所选标签",async()=>{
            if(!Services.prompt.confirm(null,"合并标签",obj.name+" → "+d.tags.find(t=>t.id===target.value).name+"，使用目标样式并保留最靠前的位置。"))return;
            await mutateTags(data=>retireTag(data,id,target.value));render(target.value);
          });
          extra.append(row);
        }
      }
      right.append(extra);
    }
    const actions=el(doc,"div","ztm-actions");
    const save=btnWB(actions,"保存",async()=>{
      const label=name.value.trim();
      if(!uniqueName(arr,label,id)||(isGroup&&label==="未分组")){error.textContent="请输入未使用的名称";return;}
      await mutateTags(data=>{
        const a=isGroup?data.groups:data.tags;
        if(!uniqueName(a,label,id))return;
        const item=isGroup?{id:obj.id,name:label}:{...obj,name:label};
        const i=a.findIndex(x=>x.id===id);
        if(i>=0)a[i]=item;else if(!old)a.push(item);
      });
      render(obj.id,isGroup);
    });save.classList.add("ztm-save");
    right.append(actions);
  }
  render();
}
function showTag(book,id){
  book.all=true;book.filter="all";book.search.value="";book.tagFilter={include:[id]};book.back();
}
function chipWB(row,t){
  const c=nodeWB(row,"span",t.name,"display:inline-flex;align-items:center;border-radius:5px;padding:2px 6px;gap:4px;max-width:100%;overflow-wrap:anywhere;white-space:normal;color:CanvasText;font:12px/1.5 system-ui;background:"+t.color+"29;border-inline-start:3px solid "+t.color);
  c.title=t.description||t.name;c.dataset.tag=t.id;return c;
}
function readTags(row,entry,data,limit=3){
  const tags=(entry.tagIds||[]).map(id=>data.tags?.find(t=>t.id===id)).filter(Boolean);
  if(!tags.length)return;
  const box=lineWB(row);
  tags.slice(0,limit).forEach(t=>chipWB(box,t));
  if(tags.length>limit){
    const more=nodeWB(box,"span","+"+(tags.length-limit),"cursor:pointer");
    more.title=tags.slice(limit).map(t=>t.name).join("、");
    more.addEventListener("click",e=>{e.stopPropagation();more.remove();tags.slice(limit).forEach(t=>chipWB(box,t));});
  }
}
function tagBar(parent,getEntry,book,staged,ensureSaved,actionRow,extraAction){
  const doc=parent.ownerDocument,bar=lineWB(parent);
  bar.className="zvb-tags";bar.style.flexBasis="100%";
  const ids=()=>getEntry()?.tagIds||staged?.tagIds||[];
  async function change(fn,recent){
    if(recent&&!getEntry()&&ensureSaved)await ensureSaved();
    const key=getEntry()?.id;
    if(key||recent)await mutateTags(d=>{
      const e=d.entries.find(x=>x.id===key);
      if(e)e.tagIds=fn(e.tagIds||[]).filter(i=>d.tags.some(t=>t.id===i));
      if(recent)rememberTag(d,recent);
    });
    if(!key&&staged)staged.tagIds=fn(staged.tagIds||[]);
    render();
  }
  function picker(){
    const {body,close}=tagDialogLayer(doc,"添加标签","zvb-tag-picker");
    close.after=render;
    const search=el(doc,"div","ztp-search");
    search.append(icon(doc,"search"));
    const q=inputWB(search,"search","");
    q.placeholder="搜索或输入名称，Enter 创建";
    body.append(search);
    const summary=el(doc,"div","ztp-selected");
    body.append(summary);
    const results=el(doc,"div","ztp-list");
    body.append(results);
    const footer=el(doc,"div","ztp-footer");
    const manage=el(doc,"button","ztp-manage","管理标签");
    manage.type="button";
    manage.addEventListener("click",e=>{e.preventDefault();close();manageTags(doc,null,book,list);});
    const done=el(doc,"button","ztp-done","完成");
    done.type="button";
    done.addEventListener("click",e=>{e.preventDefault();close();});
    footer.append(manage,el(doc,"span","ztp-spacer"),done);
    body.append(footer);
    let cursor=-1,buttons=[];
    async function toggle(id){
      await change(a=>changeTags(a,a.includes(id)?"remove":"add",id),ids().includes(id)?null:id);
      list();q.focus();
    }
    function chip(t,on,cls,extra){
      const c=el(doc,"button",cls+(on?" on":""));
      c.type="button";c.style.setProperty("--ztp-color",t.color);
      c.append(el(doc,"span","ztp-bar"),el(doc,"span","ztp-name",t.name));
      if(extra)c.append(extra);
      c.setAttribute("aria-pressed",String(!!on));
      c.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();toggle(t.id);});
      return c;
    }
    function renderSummary(d){
      summary.replaceChildren();
      const cur=ids().map(id=>d.tags.find(t=>t.id===id)).filter(Boolean);
      summary.hidden=!cur.length;
      if(!cur.length)return;
      summary.append(el(doc,"span","ztp-sel-count","已选 "+cur.length));
      for(const t of cur){
        const chipNode=chip(t,true,"ztp-sel-chip",el(doc,"span","ztp-x","×"));
        chipNode.title="移除 "+t.name;chipNode.setAttribute("aria-label","移除 "+t.name);
        summary.append(chipNode);
      }
    }
    function list(){
      results.replaceChildren();cursor=-1;buttons=[];
      const d=catalog(),s=wbKey(q.value);
      renderSummary(d);
      if(s&&uniqueName(d.tags,s)){
        const b=el(doc,"button","ztp-create","＋ 创建「"+q.value.trim()+"」");
        b.type="button";
        b.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();Promise.resolve().then(async()=>{
          const name=q.value.trim(),id=await mutateTags(data=>{
            const found=data.tags.find(t=>wbKey(t.name)===wbKey(name));
            if(found)return found.id;
            const id=wbId();data.tags.push({id,name,group:"",...standard(palette[data.tags.length%palette.length])});return id;
          });q.value="";await toggle(id);
        }).catch(report);});
        buttons.push(b);results.append(b);
      }
      if(!s&&d.recentTags.length){
        const sec=el(doc,"div","ztp-section");
        sec.append(el(doc,"div","ztp-label","最近使用"));
        const row=el(doc,"div","ztp-chips");
        for(const id of d.recentTags){const t=d.tags.find(x=>x.id===id);if(t)row.append(chip(t,ids().includes(id),"ztp-chip"));}
        sec.append(row);results.append(sec);
      }
      for(const g of groupList(d)){
        const tags=d.tags.filter(t=>t.group===g.id&&wbKey(t.name).includes(s));
        if(!tags.length)continue;
        const sec=el(doc,"div","ztp-group");
        const title=el(doc,"div","ztp-group-title");
        title.append(el(doc,"span","",g.name),el(doc,"span","ztp-group-count",String(tags.length)));
        sec.append(title);
        for(const t of tags){
          const on=ids().includes(t.id);
          const b=el(doc,"button","ztp-row"+(on?" on":""));
          b.type="button";b.style.setProperty("--ztp-color",t.color);
          b.append(el(doc,"span","ztp-bar"),el(doc,"span","ztp-check"),el(doc,"span","ztp-name",t.name));
          b.setAttribute("aria-pressed",String(on));
          b.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();toggle(t.id);});
          buttons.push(b);sec.append(b);
        }
        results.append(sec);
      }
    }
    q.oninput=list;
    q.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==="Enter"){e.preventDefault();buttons[Math.max(0,cursor)]?.click();}
      if(["ArrowDown","ArrowUp"].includes(e.key)&&buttons.length){
        e.preventDefault();cursor=(cursor+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
        buttons.forEach((b,i)=>b.classList.toggle("ztp-cursor",i===cursor));buttons[cursor].scrollIntoView({block:"nearest"});
      }
      if(e.key==="Backspace"&&!q.value&&ids().length){
        e.preventDefault();if(q.dataset.last===ids().at(-1)){toggle(ids().at(-1));delete q.dataset.last;q.placeholder="搜索标签";}
        else {q.dataset.last=ids().at(-1);q.placeholder="再按一次移除 "+catalog().tags.find(t=>t.id===ids().at(-1))?.name;}
      }
    };
    list();q.focus();
  }
  let expanded=false;
  function render(){
    const d=catalog();bar.replaceChildren();
    ids().forEach((id,i)=>{
      const t=d.tags.find(t=>t.id===id);if(!t)return;
      const c=chipWB(bar,t);
      if(!i&&getPref("tagMode"))c.title+=" · 当前高亮标签";
      const move=j=>change(a=>reorderWB(a,a.indexOf(id),j));
      const remove=()=>change(a=>a.filter(x=>x!==id));
      draggableWB(c,id,x=>change(a=>reorderWB(a,a.indexOf(x),a.indexOf(id))));
      const cross=nodeWB(c,"span","×","cursor:pointer");cross.title="从单词移除";
      cross.addEventListener("click",e=>{e.stopPropagation();remove().catch(report);});
      c.addEventListener("contextmenu",e=>{
        e.preventDefault();e.stopPropagation();
        const {body,close}=layer(doc,t.name);
        const menu=lineWB(body);
        const add=(label,fn)=>btnWB(menu,label,()=>{close();return fn();});
        add("移至首位",()=>move(0));add("向左移动",()=>move(i-1));add("向右移动",()=>move(i+1));add("移至末尾",()=>move(ids().length-1));
        add("编辑标签",()=>manageTags(doc,id,book,render));
        if(book)add("查看同标签单词",()=>showTag(book,id));
        add("从当前单词移除",remove);
      });
    });
    if(staged&&!expanded&&ids().length>4){
      for(const c of Array.from(bar.children).slice(4))c.hidden=true,c.style.display="none";
      btnWB(bar,"+"+(ids().length-4),()=>{expanded=true;render();});
    }
    if(actionRow)bar.style.display=bar.childElementCount?"flex":"none";
    else btnWB(bar,"＋ 标签",picker);
    extraAction?.(bar);
  }
  if(actionRow)btnWB(actionRow,"＋ 标签",picker);
  render();return render;
}

function tagFiltered(book,items){
  const f=book.tagFilter;if(!f)return items;
  const live=new Set(book.data.tags?.map(t=>t.id));
  const inc=(f.include||[]).filter(x=>live.has(x)),exc=f.exclude||[];
  return items.filter(e=>{
    const a=e.tagIds||[],match=x=>f.first?a[0]===x:a.includes(x);
    return (!f.empty||!a.length)&&(!inc.length||(f.any?inc.some(match):inc.every(match)))&&!exc.some(match);
  });
}
function appendFilterChoices(parent,label,options,selected,onChange){
  const doc=parent.ownerDocument;
  const controls=el(doc,"div","ztf-tri");
  controls.setAttribute("role","group");
  controls.setAttribute("aria-label",label);
  const sync=value=>{
    for(const item of controls.children)item.setAttribute("aria-pressed",String(item.dataset.v===String(value)));
  };
  for(const [value,text] of options){
    const item=el(doc,"button","",text);
    item.type="button";
    item.dataset.v=String(value);
    item.addEventListener("click",event=>{
      event.stopPropagation();
      onChange(value);
      sync(value);
    });
    controls.append(item);
  }
  sync(selected);
  parent.append(controls);
  return controls;
}

function appendTagFilterGroups(parent,data,include,exclude,onChange){
  const doc=parent.ownerDocument;
  const options=[["",tr("不限","Any")],["in",tr("包含","Include")],["out",tr("排除","Exclude")]];
  for(const group of groupList(data)){
    const tags=data.tags.filter(tag=>tag.group===group.id);
    if(!tags.length)continue;
    const section=el(doc,"div","ztf-group");
    section.append(el(doc,"div","ztf-group-title",group.name));
    for(const tag of tags){
      const row=el(doc,"div","ztf-row");
      chipWB(row,tag).classList.add("ztf-chip");
      const state=include.has(tag.id)?"in":exclude.has(tag.id)?"out":"";
      row.dataset.state=state;
      appendFilterChoices(row,tag.name,options,state,value=>{
        include.delete(tag.id);
        exclude.delete(tag.id);
        if(value==="in")include.add(tag.id);
        if(value==="out")exclude.add(tag.id);
        row.dataset.state=value;
        onChange?.();
      });
      section.append(row);
    }
    parent.append(section);
  }
}

function openTagFilter(book){
  const doc=book.doc;
  const {body,close}=layer(doc,"标签筛选");
    body.className="zvb-tag-filter";
    const tfBtn=(p,className,label,fn)=>{
      const b=el(p.ownerDocument,"button",className,label);
      b.type="button";
      b.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();Promise.resolve().then(()=>fn()).catch(err=>report(err));});
      p.append(b);return b;
    };
    const f={...book.tagFilter};
    const include=new Set(f.include),exclude=new Set(f.exclude);
    const top=el(doc,"div","ztf-top");
    const seg=el(doc,"div","ztf-seg");
    for(const [v,label] of [["and",tr("满足全部","Match all")],["or",tr("满足任一","Match any")]]){
      const b=tfBtn(seg,"",label,()=>{
        f.any=v==="or";
        for(const x of seg.querySelectorAll("button"))x.setAttribute("aria-pressed",String(x.dataset.mode===(f.any?"or":"and")));
      });
      b.dataset.mode=v;b.setAttribute("aria-pressed",String((f.any?"or":"and")===v));
    }
    const checks=el(doc,"div","ztf-checks");
    checkWB(checks,tr("仅匹配首位","First only"),f.first,v=>f.first=v);
    checkWB(checks,tr("仅无标签","Untagged only"),f.empty,v=>f.empty=v);
    top.append(seg,checks);
    body.append(top);
    const bottom=el(doc,"div","ztf-bottom");
    const countNode=el(doc,"span","ztf-count");
    const syncCount=()=>{countNode.textContent=tr("已选 ","Selected ")+(include.size+exclude.size)+tr(" 项"," items");};
    bottom.append(countNode);
    syncCount();
    appendTagFilterGroups(body,catalog(),include,exclude,syncCount);
    tfBtn(bottom,"ztf-clear",tr("清除筛选","Clear"),()=>{book.tagFilter=null;close();book.render();});
    tfBtn(bottom,"ztf-apply",tr("应用","Apply"),()=>{book.tagFilter={...f,include:[...include],exclude:[...exclude]};close();book.render();});
    tfBtn(bottom,"ztf-manage",tr("管理标签","Manage tags"),()=>{close();manageTags(doc,null,book);});
    body.append(bottom);
}
function tagTools(book,entries){
  if(!book.batch)return;
  const doc=book.doc,bar=lineWB(book.body);
  bar.style.flex="none";bar.className="zvb-tag-tools";
  const shown=new Set(entries.map(x=>x.id));
  for(const id of book.batch)if(!shown.has(id))book.batch.delete(id);
  btnWB(bar,"全选",()=>{book.batch=new Set(shown);book.render();});
  btnWB(bar,"清空",()=>{book.batch.clear();book.render();});
  btnWB(bar,"操作 ("+book.batch.size+")",()=>{
    const selected=new Set(book.batch);
    const {body,close}=layer(doc,"批量操作 · "+selected.size+" 个词条");
    if(!selected.size||!book.data.tags?.length){nodeWB(body,"p","请先创建标签并勾选单词。");return;}
    const opts=book.data.tags.map(t=>[t.id,t.name]);
    const row=lineWB(body);
    const op=selectWB(row,[["add","添加"],["remove","移除"],["first","设为首位"],["replace","替换"]],"add",v=>target.hidden=v!=="replace");
    const tag=selectWB(row,opts,opts[0][0]),target=selectWB(row,opts,opts.at(-1)[0]);target.hidden=true;
    btnWB(body,"确认应用",async()=>{
      await mutateTags(d=>{for(const e of d.entries)if(selected.has(e.id))e.tagIds=changeTags(e.tagIds,op.value,tag.value,target.value);});
      close();book.batch=null;book.render();
    });
  });
  btnWB(bar,tr("退出批量","Exit batch"),()=>{book.batch=undefined;book.render();});
}


