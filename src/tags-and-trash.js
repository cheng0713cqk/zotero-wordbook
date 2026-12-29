// Wordbook module: tags
// One ordered array per entry. Catalogue order has no effect on highlighting.
const palette=["#e05252","#ee8d32","#ffd54f","#229969","#4285f4","#965bd5","#986747","#64748b"];
const stylesWB={background:"背景高亮",solid:"实线下划线",dash:"虚线下划线",wave:"波浪下划线",none:"无高亮"};
const standard=(color,style="background",opacity=50)=>({color,style,opacity,width:1.5});
const wbKey=s=>s.trim().normalize("NFC").toLowerCase();
const wbId=()=>Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
function validPaint(p){
  return p&&Object.hasOwn(stylesWB,p.style)&&/^#[0-9a-f]{6}$/i.test(p.color)&&Number.isFinite(p.width)&&p.width>=0.5&&p.width<=6&&Number.isInteger(p.opacity)&&p.opacity>=0&&p.opacity<=100;
}
function validateTags(d){
  const sets=[];
  for(const arr of [d.groups??[],d.tags??[]]){
    const ids=new Set(),names=new Set();
    if(!Array.isArray(arr))throw Error("Invalid catalogue");
    for(const t of arr){
      if(!t||typeof t.id!=="string"||!t.id||ids.has(t.id)||typeof t.name!=="string"||!wbKey(t.name)||names.has(wbKey(t.name)))throw Error("Invalid tag");
      if(sets.length&&(!validPaint(t)||(t.group&&!sets[0].has(t.group))))throw Error("Invalid tag settings");
      ids.add(t.id);names.add(wbKey(t.name));
    }
    sets.push(ids);
  }
  for(const e of [...d.entries,...(d.trash??[]).map(item=>item.entry)]){
    delete e.technicalTerm;
    if(e.autoMasteryTagIds!==undefined){
      const owned=Array.isArray(e.autoMasteryTagIds)?e.autoMasteryTagIds:[];
      const attached=Array.isArray(e.tagIds)?e.tagIds:[];
      e.autoMasteryTagIds=[...new Set(owned.filter(id=>attached.includes(id)))];
      if(!e.autoMasteryTagIds.length)delete e.autoMasteryTagIds;
    }
    if(e.tagIds!=null&&(!Array.isArray(e.tagIds)||new Set(e.tagIds).size!==e.tagIds.length||e.tagIds.some(id=>!sets[1].has(id))))throw Error("Invalid entry tags");
  }
  if(d.recentTags&&!Array.isArray(d.recentTags))throw Error("Invalid recent tags");
}
function initTags(d){d.tags??=[];d.groups??=[];d.recentTags??=[];return d;}
function catalog(){return initTags(getVocabularyStore().snapshot());}
function mutateTags(fn){return getVocabularyStore().update(d=>fn(initTags(d)));}
function rememberTag(d,id){d.recentTags=[id,...d.recentTags.filter(x=>x!==id)].slice(0,5);}
function changeTags(ids,action,id,to){
  const a=[...(ids||[])];
  if(action==="remove")return a.filter(x=>x!==id);
  if(action==="replace")return [...new Set(a.map(x=>x===id?to:x))];
  if(action==="first")return [id,...a.filter(x=>x!==id)];
  if(!a.includes(id))getPref("tagFirst")?a.unshift(id):a.push(id);
  return a;
}
function retireTag(d,id,to){
  d.tags=d.tags.filter(t=>t.id!==id);
  d.recentTags=d.recentTags.filter(x=>x!==id);
  for(const e of [...d.entries,...(d.trash??[]).map(item=>item.entry)])if(e.tagIds?.includes(id))e.tagIds=changeTags(e.tagIds,to?"replace":"remove",id,to);
}
function paints(){
  const fallback={learning:standard(getPref("highlightColor"),"background",getPref("opacity")),mastered:standard("#229969","none"),empty:standard("#64748b","none")};
  try{const p=JSON.parse(getPref("paints"));if(Object.keys(fallback).every(k=>validPaint(p[k])))return p;}catch{}
  return fallback;
}
function paintFor(entry,map,p){
  return getPref("tagMode")?map.get(entry.tagIds?.[0])||p.empty:entry.mastered?p.mastered:p.learning;
}
// Keep the legacy integer preference untouched until the user adjusts the control.
function wbClampOffset(value){
  return Math.max(-10,Math.min(10,Math.round(value*2)/2));
}
function wbUnderlineOffset(){
  const halves=getPref("underlineHalfPixels");
  return wbClampOffset(Number.isInteger(halves)?halves/2:Number(getPref("underlineOffset"))||0);
}
function drawWB(mark,p,word,offset=wbUnderlineOffset()){
  if(!p||p.style==="none"||!p.opacity)return;
  if(p.style==="background"){
    mark.setAttribute("fill",p.color);mark.setAttribute("fill-opacity",p.opacity/100);
  }else{
    const pts=mark.getAttribute("points").split(" ").map(x=>x.split(",").map(Number));
    const edge=Math.hypot(pts[0][0]-pts[3][0],pts[0][1]-pts[3][1])||1;
    const dx=(pts[0][0]-pts[3][0])/edge*offset,dy=(pts[0][1]-pts[3][1])/edge*offset;
    const [x,y]=[pts[0][0]+dx,pts[0][1]+dy], [xx,yy]=[pts[1][0]+dx,pts[1][1]+dy],len=Math.hypot(xx-x,yy-y);
    if(!len)return;
    mark=mark.ownerDocument.createElementNS("http://www.w3.org/2000/svg","path");
    let path="M0 0 L"+len+" 0";
    if(p.style==="wave"){
      path="M0 0";
      const n=Math.max(1,Math.round(len/(3+p.width)));
      for(let i=0;i<n;i++)path+=" q "+len/n/2+" "+((i%2?1:-1)*(2+p.width))+" "+len/n+" 0";
    }
    mark.setAttribute("d",path);
    mark.setAttribute("transform","translate("+x+" "+y+") rotate("+Math.atan2(yy-y,xx-x)*180/Math.PI+")");
    mark.setAttribute("fill","none");mark.setAttribute("stroke",p.color);
    mark.setAttribute("stroke-width",p.width);mark.setAttribute("stroke-opacity",p.opacity/100);
    if(p.style==="dash")mark.setAttribute("stroke-dasharray","4 3");
  }
  mark.setAttribute("data-word",word);return mark;
}
function nodeWB(parent,tag,text,style=""){
  const n=el(parent.ownerDocument,tag,"",text);n.style.cssText=style;parent.append(n);return n;
}
const lineWB=p=>nodeWB(p,"div",null,"display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:5px 0;min-width:0");
function btnWB(p,label,fn){
  const n=nodeWB(p,"button",label,"font:inherit;font-size:13px;cursor:pointer;border:1px solid #8884;background:#8881;color:inherit;border-radius:6px;padding:4px 8px;min-height:26px;width:auto;white-space:normal;overflow-wrap:anywhere");
  n.type="button";
  n.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();Promise.resolve().then(()=>fn(e)).catch(err=>{report(err);Services.prompt?.alert(null,vt("title"),String(err));});});
  return n;
}
function inputWB(p,type,value,change){
  const n=nodeWB(p,"input");n.type=type;
  if(type==="checkbox")n.checked=!!value;else n.value=value??"";
  if(change)n.addEventListener("change",()=>change(type==="checkbox"?n.checked:n.value));
  return n;
}
function selectWB(p,options,value,change){
  const doc=p.ownerDocument;
  const style="max-width:100%;font:inherit;color:inherit;background:Canvas;padding:4px;border:1px solid #8886;border-radius:5px";
  if(doc.getElementById("desk")){
    const menu=doc.createXULElement("menulist");
    menu.classList.add("zvb-native-select");
    menu.style.cssText=style+";margin:0;text-align:start";
    const popup=doc.createXULElement("menupopup");
    for(const [id,label] of options){
      const item=doc.createXULElement("menuitem");
      item.setAttribute("value",String(id));
      item.setAttribute("label",label);
      popup.append(item);
    }
    menu.append(popup);
    p.append(menu);
    menu.value=String(value);
    if(change)menu.addEventListener("command",()=>change(menu.value));
    return menu;
  }
  const n=nodeWB(p,"select",null,style);
  for(const [id,label] of options){const opt=nodeWB(n,"option",label);opt.value=id;}
  n.value=value;
  if(change)n.addEventListener("change",()=>change(n.value));
  return n;
}
function checkWB(p,label,value,fn){
  const l=nodeWB(p,"label",null,"display:inline-flex;align-items:center;gap:4px;cursor:pointer");
  const n=inputWB(l,"checkbox",value,fn);nodeWB(l,"span",label);return n;
}
const layers=new Set();
function layer(doc,title,wide=false){
  const bg=nodeWB(doc.body||doc.documentElement,"div",null,"position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#10182039;color:CanvasText;font:14px/1.5 system-ui");
  bg.className="zvb-layer";
  const panel=nodeWB(bg,"div",null,"box-sizing:border-box;width:min("+ (wide?760:410)+"px,96vw);max-height:90vh;overflow:auto;background:Canvas;padding:16px;border-radius:12px;box-shadow:0 8px 45px #0004;overflow-wrap:anywhere");
  panel.setAttribute("role","dialog");panel.setAttribute("aria-label",title);
  const bar=lineWB(panel);nodeWB(bar,"strong",title,"flex:1;font-size:16px");
  const keys=e=>{if(e.key==="Escape"&&[...layers].at(-1)===close){e.stopPropagation();e.preventDefault();close();}};
  function close(){if(!layers.delete(close))return;close.before?.();bg.remove();doc.removeEventListener("keydown",keys,true);doc.defaultView?.removeEventListener("unload",close);close.after?.();}
  layers.add(close);doc.defaultView?.addEventListener("unload",close);
  doc.addEventListener("keydown",keys,true);
  btnWB(bar,"×",close).title="关闭";
  bg.addEventListener("mousedown",e=>{e.stopPropagation();if(e.target===bg)close();});
  const body=nodeWB(panel,"div");return {body,close};
}
function styleEditor(root,p,save){
  const row=lineWB(root);
  const style=selectWB(row,Object.entries(stylesWB),p.style,v=>{p.style=v;update();});
  const color=inputWB(row,"color",p.color);
  const hex=inputWB(row,"text",p.color);hex.style.width="84px";
  const sliders=lineWB(root);
  nodeWB(sliders,"span","不透明度");
  const alpha=inputWB(sliders,"range",p.opacity);alpha.style.width="105px";
  style.setAttribute("aria-label","高亮样式");
  color.setAttribute("aria-label","高亮颜色");
  hex.setAttribute("aria-label","高亮颜色代码");
  alpha.setAttribute("aria-label","高亮不透明度");
  const label=nodeWB(sliders,"span");
  const size=selectWB(sliders,[0.5,1,1.5,2,2.5,3,4,5,6].map(n=>[n,n+" px"]),p.width,v=>{p.width=+v;update();});
  size.setAttribute("aria-label","下划线宽度");
  const preview=nodeWB(root,"div","The welding parameters affect penetration.","margin:8px 0 12px;padding:8px;border:1px solid #8884;border-radius:6px");
  preview.replaceChildren();nodeWB(preview,"span","The ");
  const sample=nodeWB(preview,"strong","welding");nodeWB(preview,"span"," parameters affect penetration.");
  function update(commit=true){
    color.value=hex.value=p.color;label.textContent=p.opacity+"%";
    sliders.style.display=p.style==="none"?"none":"flex";
    size.hidden=["background","none"].includes(p.style);
    const c=p.color+Math.round(p.opacity*2.55).toString(16).padStart(2,"0");
    sample.style.cssText=p.style==="background"?"background:"+c:p.style==="none"?"":"text-decoration:underline "+({solid:"solid",dash:"dashed",wave:"wavy"}[p.style])+" "+c+" "+p.width+"px";
    if(commit)save();
  }
  hex.onchange=()=>{if(/^#[a-f0-9]{6}$/i.test(hex.value))p.color=hex.value;update();};
  color.oninput=()=>{p.color=color.value;update();};
  alpha.oninput=()=>{p.opacity=+alpha.value;update();};
  update(false);
}
function openVocabularyTrash(doc,store){
  const {body,close}=layer(doc,"回收站",true);
  const view=doc.defaultView;
  const search=inputWB(body,"search","");
  search.placeholder="搜索回收站";
  search.setAttribute("aria-label","搜索回收站");
  search.style.cssText+=";width:100%;box-sizing:border-box";
  const tools=lineWB(body);
  const list=nodeWB(body,"div");
  const status=nodeWB(body,"p");
  status.setAttribute("role","status");
  const chosen=new Set();
  let busy=false;
  let alive=true;

  async function update(ids,permanent){
    if(!alive||busy||!ids.size)return;
    if(permanent&&!Services.prompt.confirm(view,"彻底删除词条","彻底删除选中的 "+ids.size+" 个词条？此操作无法撤销。"))return;
    busy=true;
    draw();
    try{
      if(permanent){
        await deleteVocabularyTrash(store,ids);
        status.textContent="已彻底删除所选词条";
      }else{
        const {count,conflicts}=await restoreVocabularyEntries(store,ids);
        status.textContent="已恢复 "+count+" 个词条"+(conflicts.length?"。"+restoreConflictMessage(conflicts):"");
      }
    }finally{
      busy=false;
      if(alive)draw();
    }
  }

  function draw(){
    const trash=store.snapshot().trash??[];
    const existing=new Set(trash.map(item=>item.id));
    for(const id of chosen)if(!existing.has(id))chosen.delete(id);
    const query=wbKey(search.value);
    const visible=trash.filter(({entry})=>!query||[entry.word,entry.meaning,entry.note,entry.forms].some(text=>wbKey(text??"").includes(query)))
      .sort((a,b)=>b.deletedAt-a.deletedAt);
    const controls=(label,fn,disabled)=>{
      const button=btnWB(tools,label,fn);
      button.disabled=busy||disabled;
      return button;
    };
    tools.replaceChildren();
    const all=checkWB(tools,"全选",!!visible.length&&visible.every(item=>chosen.has(item.id)),checked=>{
      for(const item of visible)if(checked)chosen.add(item.id);else chosen.delete(item.id);
      draw();
    });
    all.disabled=busy||!visible.length;
    all.indeterminate=chosen.size>0&&!all.checked;
    controls("恢复所选",()=>update(new Set(chosen),false),!chosen.size);
    controls("彻底删除所选",()=>update(new Set(chosen),true),!chosen.size);
    controls("清空回收站",()=>update(new Set(trash.map(item=>item.id)),true),!trash.length);
    nodeWB(tools,"span",chosen.size?"已选 "+chosen.size:"共 "+trash.length+" 个词条");
    list.replaceChildren();
    if(!visible.length){
      nodeWB(list,"p",trash.length?"没有匹配的词条":"回收站为空");
      return;
    }
    for(const item of visible){
      const row=lineWB(list);
      row.style.cssText+=";border-top:1px solid #8884;padding:6px 0";
      const check=checkWB(row,item.entry.word,chosen.has(item.id),checked=>{
        if(checked)chosen.add(item.id);else chosen.delete(item.id);
        draw();
      });
      check.disabled=busy;
      const info=nodeWB(row,"small",new Date(item.deletedAt).toLocaleString(),"flex:1;color:GrayText");
      const meaning=dictionaryMarkdownPreview(item.entry.meaning);
      if(meaning)info.title=meaning;
      btnWB(row,"恢复",()=>update(new Set([item.id]),false)).disabled=busy;
      btnWB(row,"彻底删除",()=>update(new Set([item.id]),true)).disabled=busy;
    }
  }

  search.addEventListener("input",()=>{
    chosen.clear();
    draw();
  });
  const unsubscribe=store.subscribe(()=>{if(alive&&!busy)draw();});
  close.after=()=>{
    alive=false;
    unsubscribe();
  };
  draw();
  search.focus();
}

