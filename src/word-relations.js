const relationColors={family:"#3973c4",confusable:"#ad6128",synonym:"#36826a",antonym:"#a44975",custom:"#7256a1"};
function openVocabularyRelationPicker(doc,store,entry,readingFor,setMenu,anchor,preset,position){
  const title="添加关联 · "+entry.word+(preset?" ↔ "+preset.word:"");
  const dialog=anchor?null:layer(doc,title);
  const body=dialog?.body??nodeWB(doc.getElementById("desk"),"div");
  const close=dialog?.close??(()=>body.remove());
  if(dialog){
    body.className="zvb-rel-picker";
    setMenu(close);
  }else{
    body.className="wb-rel-menu wb-rel-picker";
    setMenu(body);
    nodeWB(body,"strong",title);
  }
  const search=preset?null:inputWB(body,"search","");
  if(search)search.placeholder="搜索已收藏的单词或释义";
  const list=search&&nodeWB(body,"div",null,"max-height:22vh;overflow:auto");
  const options=lineWB(body);
  const types=new Map();
  let chosen=preset?.id,type="family",adding=false;
  for(const [key,label] of Object.entries(vocabularyRelationTypes)){
    const button=btnWB(options,label,()=>{type=key;refresh();});
    button.style.color=relationColors[key];
    types.set(key,button);
  }
  const note=nodeWB(body,"textarea");
  note.placeholder="关联说明（可选）";
  note.setAttribute("aria-label","关联说明");
  note.rows=3;
  note.maxLength=10000;
  const status=nodeWB(body,"small");
  status.setAttribute("role","status");
  const tools=lineWB(body);
  tools.style.justifyContent="flex-end";
  btnWB(tools,"取消",close);
  const submit=btnWB(tools,"添加关联",async()=>{
    if(adding||!chosen||!type||!body.isConnected)return;
    adding=submit.disabled=true;
    try{
      await addVocabularyRelation(store,entry.id,chosen,type,note.value,position);
      close();
    }catch(error){
      status.textContent=error.message;
      adding=submit.disabled=false;
    }
  });
  submit.style.cssText="background:#2861d8;color:white;padding:6px 12px;border:0;border-radius:6px";
  function refresh(){
    const used=new Set(activeVocabularyRelations(store.snapshot(),entry)
      .filter(row=>row.other.id===chosen).map(row=>row.link.type));
    for(const [key,b] of types)b.disabled=used.has(key);
    if(!type||used.has(type))type=[...types.keys()].find(key=>!used.has(key));
    for(const [key,b] of types)b.setAttribute("aria-pressed",String(key===type));
    submit.disabled=adding||!chosen||!type;
    status.textContent=!type?"已添加全部关联类型":used.size?"已有关联类型不可重复添加":"";
  }
  body.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==="Escape"){e.preventDefault();close();}
    if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();submit.click();}
  };
  function draw(){
    const data=store.snapshot();
    const query=wbKey(search.value);
    const available=data.entries.filter(item=>item.id!==entry.id&&(wbKey(item.word).includes(query)||wbKey(item.meaning).includes(query)))
      .sort((a,b)=>a.word.localeCompare(b.word));
    const shown=available.slice(0,80);
    if(!shown.some(item=>item.id===chosen))chosen=undefined;
    refresh();
    list.replaceChildren();
    if(!shown.length)nodeWB(list,"p","没有匹配的词条");
    for(const item of shown){
      const reading=readingFor(item);
      const button=btnWB(list,item.word,()=>{
        chosen=item.id;
        for(const option of list.children)option.setAttribute("aria-pressed",String(option.dataset.id===chosen));
        refresh();
      });
      button.dataset.id=item.id;
      button.setAttribute("aria-pressed",String(chosen===item.id));
      button.style.cssText="display:block;width:100%;text-align:start;margin-bottom:4px;padding:6px 9px;border:1px solid #8884;border-radius:6px;background:Canvas;color:CanvasText;cursor:pointer";
      if(reading.partOfSpeech)nodeWB(button,"small","  "+reading.partOfSpeech);
      const preview=dictionaryMarkdownPreview(reading.meaning);
      if(preview)nodeWB(button,"span",preview,"display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:GrayText");
    }
    if(available.length>shown.length)nodeWB(list,"small","继续输入关键词以缩小范围。");
  }
  if(search){search.addEventListener("input",draw);draw();}
  else refresh();
  if(dialog){search.focus();return;}
  const win=doc.defaultView;
  body.style.left=Math.max(0,Math.min(anchor.left,win.innerWidth-body.offsetWidth-8))+"px";
  body.style.top=Math.max(0,Math.min(anchor.bottom,win.innerHeight-body.offsetHeight-8))+"px";
  (search||note).focus();
}

function bindWordRelationDrop(section,rows,entry,getDrag,open){
  const pane=section.parentNode;
  let marked;
  function clear(){
    section.classList.remove("wb-rel-target");
    if(marked)delete marked.dataset.drop;
    marked=null;
  }
  function locate(e){
    clear();
    const drag=getDrag();
    if(!drag?.wordId||drag.wordId===entry.id)return;
    if(!drag.revealed){
      drag.revealed=true;
      section.open=true;
      section.scrollIntoView({block:"nearest"});
    }
    drag.clearDrop=clear;
    section.classList.add("wb-rel-target");
    if(!section.contains(e.target))return;
    e.preventDefault();
    e.dataTransfer.dropEffect="copy";
    marked=e.target.closest(".wb-rel-row");
    if(!rows.has(marked)){marked=null;return {};}
    const rect=marked.getBoundingClientRect();
    const after=e.clientY>rect.top+rect.height/2;
    marked.dataset.drop=after?"after":"before";
    return {link:rows.get(marked),after};
  }
  pane.ondragover=locate;
  pane.ondragleave=e=>{if(!pane.contains(e.relatedTarget))clear();};
  section.ondrop=e=>{
    const pos=locate(e);
    clear();
    if(pos)open({left:e.clientX,bottom:e.clientY},getDrag().wordId,pos.link?pos:undefined);
  };
}

function vocabularyGraphData(data,entry,showAll){
  const active=new Map(data.entries.filter(item=>item.relationId).map(item=>[item.relationId,item]));
  const focus=data.entries.find(item=>item.id===entry.id||(entry.relationId&&item.relationId===entry.relationId));
  const focusId=focus&&(focus.relationId??focus.id);
  const edges=(data.relations??[]).filter(link=>active.has(link.a)&&active.has(link.b)&&
    (showAll||link.a===focusId||link.b===focusId));
  const nodes=new Map();
  for(const {a,b} of edges){
    nodes.set(a,active.get(a));
    nodes.set(b,active.get(b));
  }
  if(!showAll&&focus)nodes.set(focusId,focus);
  return {nodes,edges,focusId};
}

function layoutVocabularyGraph(graph){
  const {nodes,edges,focusId}=graph;
  const neighbors=new Map([...nodes.keys()].map(id=>[id,new Set()]));
  for(const {a,b} of edges){neighbors.get(a).add(b);neighbors.get(b).add(a);}
  const sorted=[...nodes.keys()].sort((a,b)=>Number(b===focusId)-Number(a===focusId)||
    neighbors.get(b).size-neighbors.get(a).size||nodes.get(a).word.localeCompare(nodes.get(b).word));
  const seen=new Set(),components=[];
  for(const id of sorted){
    if(seen.has(id))continue;
    seen.add(id);
    const rings=[[id]];
    for(let level=0;level<rings.length;level++){
      const next=[];
      for(const source of rings[level]){
        for(const target of neighbors.get(source)){
          if(!seen.has(target)){seen.add(target);next.push(target);}
        }
      }
      if(next.length)rings.push(next);
    }
    let radius=0;
    const points=[];
    for(const [level,ring] of rings.entries()){
      if(level)radius=Math.max(radius+118,ring.length*120/(2*Math.PI));
      ring.forEach((key,index)=>{
        const angle=index*2*Math.PI/ring.length-Math.PI/2;
        points.push([key,{x:Math.cos(angle)*radius,y:Math.sin(angle)*radius,degree:neighbors.get(key).size}]);
      });
    }
    const extent=radius+110;
    components.push({points,extent});
  }
  const positions=new Map();
  if(!components.length)return {positions,width:300,height:220};
  const columns=Math.ceil(Math.sqrt(components.length));
  const sizes=Array(columns).fill(0);
  for(const [index,{extent}] of components.entries())
    sizes[index%columns]=Math.max(sizes[index%columns],2*extent);
  let top=0;
  for(let offset=0;offset<components.length;offset+=columns){
    let left=0,height=0;
    for(const [column,{points,extent}] of components.slice(offset,offset+columns).entries()){
      for(const [key,point] of points)positions.set(key,{...point,x:left+sizes[column]/2+point.x,y:top+extent+point.y});
      left+=sizes[column];
      height=Math.max(height,extent*2);
    }
    top+=height;
  }
  return {positions,width:sizes.reduce((sum,size)=>sum+size,0),height:top};
}

function vocabularyGraphZoom(view,factor,atX,atY){
  const width=Math.max(view.minimum,Math.min(view.maximum,view.width*factor));
  const ratio=width/view.width;
  return {...view,width,height:view.height*ratio,
    x:view.x+(view.width-width)*atX,y:view.y+view.height*(1-ratio)*atY};
}

function openVocabularyGraph(doc,store,entry,readingFor,select){
  const {body,close}=layer(doc,"关联词图谱",true);
  body.classList.add("zvb-word-graph");
  body.parentElement.style.width="min(1000px,96vw)";
  const win=doc.defaultView;
  const ns="http://www.w3.org/2000/svg";
  function svgNode(parent,tag,attributes={},text){
    const node=doc.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));
    if(text!==undefined)node.textContent=text;
    parent.append(node);
    return node;
  }
  const colors=relationColors;
  nodeWB(body,"style",`
.zvb-word-graph svg.wbg-canvas{display:block;width:100%;height:min(54vh,540px);min-height:170px;background:light-dark(#f8fafd,#252b34);border:1px solid #8884;border-radius:9px;touch-action:none;cursor:grab}
.zvb-word-graph svg.wbg-canvas[data-panning]{cursor:grabbing}
.zvb-word-graph .wbg-target{cursor:pointer;outline:none}
.zvb-word-graph .wbg-node text{fill:CanvasText;font:14px system-ui;stroke:light-dark(#f8fafd,#252b34);stroke-width:4px;paint-order:stroke;stroke-linejoin:round;user-select:none}
.zvb-word-graph .wbg-node:is(:hover,:focus-visible) circle{stroke:LinkText;stroke-width:3px}
.zvb-word-graph .wbg-link-visible{fill:none;stroke-width:2px;opacity:.67;pointer-events:none}
.zvb-word-graph .wbg-link:is(:hover,:focus-visible) .wbg-link-visible,.zvb-word-graph .wbg-link[data-chosen] .wbg-link-visible{stroke-width:4px;opacity:1}
.zvb-word-graph .wbg-controls button[aria-pressed=true]{color:light-dark(#225dc0,#a9caff);background:light-dark(#e8efff,#334b70)}
.zvb-word-graph .wbg-inspector{min-height:57px;padding:8px 0;overflow-wrap:anywhere}
`);
  const tools=lineWB(body);tools.className="wbg-controls";
  let showAll=false,view,scene,pressed,ignoreClick=false;
  const localButton=btnWB(tools,"当前词",()=>switchMode(false));
  const allButton=btnWB(tools,"全部关联词",()=>switchMode(true));
  const zoomOut=btnWB(tools,"−",()=>zoom(1.23,.5,.5));zoomOut.setAttribute("aria-label","缩小");
  const zoomIn=btnWB(tools,"＋",()=>zoom(.81,.5,.5));zoomIn.setAttribute("aria-label","放大");
  btnWB(tools,"适合窗口",()=>fit());
  const svg=svgNode(body,"svg",{class:"wbg-canvas",role:"group","aria-label":"手动词条关联图谱"});
  const edgeLayer=svgNode(svg,"g"),nodeLayer=svgNode(svg,"g");
  const legend=lineWB(body);
  const inspector=nodeWB(body,"div");inspector.className="wbg-inspector";
  inspector.setAttribute("role","status");
  const instruction="拖动画布移动，滚轮缩放。点单词跳转，点连线查看关系说明。";
  let pinnedLink,activeLink;
  function inspect(title,notes){
    inspector.replaceChildren();
    nodeWB(inspector,"strong",title);
    if(notes)nodeWB(inspector,"div",notes);
  }
  function restoreInspector(){
    if(pinnedLink)inspect(pinnedLink.title,pinnedLink.note);
    else inspect(scene?.nodes.size?instruction:"没有可显示的关联词。");
  }
  function paintView(){
    if(view)svg.setAttribute("viewBox",[view.x,view.y,view.width,view.height].join(" "));
  }
  function fit(){
    if(!scene)return;
    const rect=svg.getBoundingClientRect();
    const ratio=rect.width>0&&rect.height>0?rect.width/rect.height:1.65;
    const width=Math.max(scene.width,scene.height*ratio,280);
    const height=width/ratio;
    view={x:(scene.width-width)/2,y:(scene.height-height)/2,width,height,minimum:Math.min(200,width),maximum:width*5};
    paintView();
  }
  function zoom(factor,atX,atY){
    if(!view)return;
    view=vocabularyGraphZoom(view,factor,atX,atY);
    paintView();
  }
  function switchMode(all){
    showAll=all;
    draw(true);
  }
  function activate(target,run){
    target.addEventListener("click",event=>{
      if(ignoreClick)return;
      event.stopPropagation();
      run();
    });
    target.addEventListener("keydown",event=>{
      if(event.key!=="Enter"&&event.key!==" ")return;
      event.preventDefault();event.stopPropagation();
      run();
    });
  }
  function trackDetails(target,show){
    target.addEventListener("pointerenter",show);
    target.addEventListener("pointerleave",restoreInspector);
    target.addEventListener("focus",show);
    target.addEventListener("blur",restoreInspector);
  }
  function draw(reset){
    const graph=vocabularyGraphData(store.snapshot(),entry,showAll);
    const {positions,width,height}=layoutVocabularyGraph(graph);
    scene={...graph,width,height};
    pinnedLink=activeLink=undefined;
    localButton.setAttribute("aria-pressed",String(!showAll));
    allButton.setAttribute("aria-pressed",String(showAll));
    edgeLayer.replaceChildren();nodeLayer.replaceChildren();legend.replaceChildren();
    const byPair=new Map();
    for(const link of graph.edges){
      const pair=vocabularyRelationKey(link.a,link.b,"");
      if(!byPair.has(pair))byPair.set(pair,[]);
      byPair.get(pair).push(link);
    }
    for(const links of byPair.values()){
      const a=positions.get(links[0].a),b=positions.get(links[0].b);
      const length=Math.hypot(b.x-a.x,b.y-a.y)||1;
      for(const [index,link] of links.entries()){
        const offset=(index-(links.length-1)/2)*26;
        const cx=(a.x+b.x)/2-(b.y-a.y)/length*offset;
        const cy=(a.y+b.y)/2+(b.x-a.x)/length*offset;
        const path=`M ${a.x},${a.y} Q ${cx},${cy} ${b.x},${b.y}`;
        const title=graph.nodes.get(link.a).word+" ↔ "+graph.nodes.get(link.b).word+" · "+vocabularyRelationTypes[link.type];
        const target=svgNode(edgeLayer,"g",{class:"wbg-target wbg-link",role:"button",tabindex:0,"aria-label":title});
        svgNode(target,"path",{d:path,class:"wbg-link-visible",stroke:colors[link.type]});
        svgNode(target,"path",{d:path,fill:"none",stroke:"transparent","stroke-width":16,"pointer-events":"stroke"});
        trackDetails(target,()=>inspect(title,link.note||"无补充说明"));
        activate(target,()=>{
          activeLink?.removeAttribute("data-chosen");
          activeLink=target;
          target.setAttribute("data-chosen","");
          pinnedLink={title,note:link.note||"无补充说明"};
          restoreInspector();
        });
      }
    }
    for(const [id,wordEntry] of graph.nodes){
      const p=positions.get(id);
      const target=svgNode(nodeLayer,"g",{class:"wbg-target wbg-node",role:"button",tabindex:0,
        transform:`translate(${p.x} ${p.y})`,"aria-label":"打开词条 "+wordEntry.word});
      const radius=id===graph.focusId?14:Math.min(11,7+p.degree);
      svgNode(target,"circle",{r:radius,fill:id===graph.focusId?"#3272d2":"#647e96",stroke:"Canvas","stroke-width":2});
      const label=wordEntry.word.length>32?wordEntry.word.slice(0,31)+"…":wordEntry.word;
      svgNode(target,"text",{"text-anchor":"middle",y:radius+17},label);
      let preview;
      trackDetails(target,()=>{
        if(!preview){
          const reading=readingFor(wordEntry);
          preview=dictionaryMarkdownPreview(reading.meaning).slice(0,220)||"暂无释义";
          if(reading.partOfSpeech)preview=reading.partOfSpeech+" · "+preview;
        }
        inspect(wordEntry.word,preview);
      });
      activate(target,()=>{close();select(wordEntry.id);});
    }
    for(const type of new Set(graph.edges.map(link=>link.type))){
      const item=nodeWB(legend,"span",null,"display:inline-flex;align-items:center;gap:4px;margin-inline-end:8px");
      nodeWB(item,"span","●","color:"+colors[type]);
      nodeWB(item,"small",vocabularyRelationTypes[type]);
    }
    restoreInspector();
    if(reset||!view)fit();
  }
  function move(event){
    if(!pressed||event.pointerId!==pressed.id)return;
    const dx=event.clientX-pressed.x,dy=event.clientY-pressed.y;
    if(!pressed.dragging&&Math.hypot(dx,dy)<4)return;
    pressed.dragging=true;
    svg.setAttribute("data-panning","");
    const bounds=svg.getBoundingClientRect();
    if(!bounds.width||!bounds.height)return;
    view={...pressed.view,x:pressed.view.x-dx*pressed.view.width/bounds.width,
      y:pressed.view.y-dy*pressed.view.height/bounds.height};
    paintView();
    event.preventDefault();
  }
  function release(event){
    if(!pressed||(event&&event.type!=="blur"&&event.pointerId!==pressed.id))return;
    ignoreClick=pressed.dragging;
    pressed=undefined;
    svg.removeAttribute("data-panning");
    win.removeEventListener("pointermove",move,true);
    win.removeEventListener("pointerup",release,true);
    win.removeEventListener("pointercancel",release,true);
    win.removeEventListener("blur",release);
  }
  svg.addEventListener("pointerdown",event=>{
    if(event.button!==0||!view||pressed)return;
    ignoreClick=false;
    pressed={id:event.pointerId,x:event.clientX,y:event.clientY,view,dragging:false};
    win.addEventListener("pointermove",move,true);
    win.addEventListener("pointerup",release,true);
    win.addEventListener("pointercancel",release,true);
    win.addEventListener("blur",release);
  });
  svg.addEventListener("wheel",event=>{
    event.preventDefault();
    const bounds=svg.getBoundingClientRect();
    if(bounds.width&&bounds.height)
      zoom(event.deltaY>0?1.18:.85,(event.clientX-bounds.left)/bounds.width,(event.clientY-bounds.top)/bounds.height);
  },{passive:false});
  const unsubscribe=store.subscribe(()=>draw(false));
  close.after=()=>{release();unsubscribe();};
  draw(true);
  localButton.focus();
}

function bindRelationDrag(list,rows,move){
  const doc=list.ownerDocument,win=doc.defaultView;
  const pane=list.closest("article");
  list.addEventListener("pointerdown",event=>{
    if(event.button!==0||!event.isPrimary)return;
    const row=event.target.closest(".wb-rel-row");
    if(!row||event.target.closest("button:not(.wb-rel-grip)"))return;
    const grip=event.target.closest(".wb-rel-grip");
    const id=event.pointerId;
    let active=false,target,after,y=event.clientY,frame;
    function clear(){
      target?.removeAttribute("data-drop");
      target=null;
    }
    function locate(){
      clear();
      for(const candidate of rows.keys()){
        const rect=candidate.getBoundingClientRect();
        if(y<=rect.bottom||candidate===list.lastElementChild){
          if(candidate===row)return;
          target=candidate;
          after=y>rect.top+rect.height/2;
          target.dataset.drop=after?"after":"before";
          return;
        }
      }
    }
    function scroll(){
      if(!row.isConnected)return finish();
      const rect=pane.getBoundingClientRect();
      const step=y<rect.top+30?-8:y>rect.bottom-30?8:0;
      if(step){pane.scrollTop+=step;locate();}
      frame=win.requestAnimationFrame(scroll);
    }
    function start(){
      if(!row.isConnected)return finish();
      active=true;
      row.classList.add("wb-rel-moving");
      row.setPointerCapture(id);
      scroll();
    }
    const timer=win.setTimeout(start,grip?0:300);
    function drag(e){
      if(e.pointerId!==id)return;
      if(!active){
        if(!grip&&Math.hypot(e.clientX-event.clientX,e.clientY-event.clientY)>6)finish();
        return;
      }
      e.preventDefault();
      y=e.clientY;
      locate();
    }
    function finish(e){
      if(e?.pointerId!=null&&e.pointerId!==id)return;
      win.clearTimeout(timer);
      win.cancelAnimationFrame(frame);
      win.removeEventListener("pointermove",drag,true);
      for(const type of ["pointerup","pointercancel","blur"])win.removeEventListener(type,finish,true);
      row.classList.remove("wb-rel-moving");
      if(row.hasPointerCapture(id))row.releasePointerCapture(id);
      if(active&&target&&row.isConnected&&e?.type==="pointerup")
        move(rows.get(row),rows.get(target),after).catch(report);
      clear();
    }
    win.addEventListener("pointermove",drag,true);
    for(const type of ["pointerup","pointercancel","blur"])win.addEventListener(type,finish,true);
  });
}
function renderVocabularyRelations(parent,data,store,entry,readingFor,select,setMenu,getDrag,beforeSave){
  const doc=parent.ownerDocument;
  const tools=lineWB(parent);
  const rows=new Map();
  function open(anchor,id,position){
    const preset=id&&data.entries.find(item=>item.id===id);
    if(id&&!preset)return;
    openVocabularyRelationPicker(doc,store,entry,readingFor,setMenu,anchor,preset,position);
  }
  const add=btnWB(tools,"＋ 关联词",()=>open(add.getBoundingClientRect()));
  bindWordRelationDrop(parent,rows,entry,getDrag,open);
  btnWB(tools,"查看图谱",()=>openVocabularyGraph(doc,store,entry,readingFor,select));
  const links=activeVocabularyRelations(data,entry);
  if(!links.length)return nodeWB(parent,"small","还没有关联词。");
  const compare=addRelationAI(tools,store,entry,links,beforeSave);
  const list=nodeWB(parent,"div");
  function menuAt(anchor,options){
    const popup=nodeWB(doc.getElementById("desk"),"div");
    setMenu(popup);
    popup.className="wb-rel-menu";
    for(const [label,run] of options){
      const option=btnWB(popup,label,()=>{popup.remove();return run();});
      option.className="nav";
    }
    const rect=anchor.getBoundingClientRect();
    popup.style.left=Math.max(0,rect.right-popup.offsetWidth)+"px";
    popup.style.top=Math.max(0,Math.min(rect.bottom,doc.defaultView.innerHeight-popup.offsetHeight))+"px";
  }
  for(const {link,other} of links){
    const row=nodeWB(list,"div");
    row.className="wb-rel-row";
    rows.set(row,link);
    const grip=nodeWB(row,"span","⠿");
    grip.className="wb-rel-grip";
    grip.title="拖动排序";
    const text=nodeWB(row,"div",null,"min-width:0");
    const navigate=btnWB(text,other.word,()=>select(other.id));
    navigate.style.cssText="padding:0;border:0;background:none;color:var(--blue,LinkText);font:inherit;font-weight:650;cursor:pointer";
    const reading=readingFor(other);
    if(reading.partOfSpeech)nodeWB(text,"small"," "+reading.partOfSpeech);
    const preview=dictionaryMarkdownPreview(reading.meaning);
    if(preview)nodeWB(text,"div",preview,"white-space:nowrap;overflow:hidden;text-overflow:ellipsis");
    if(link.note)showRelationNote(text,link.note);
    const typeButton=btnWB(row,vocabularyRelationTypes[link.type]+" ▾",()=>menuAt(typeButton,
      Object.entries(vocabularyRelationTypes).map(([type,label])=>[
        (type===link.type?"✓ ":"")+label,()=>editVocabularyRelation(store,link,{type})
      ])));
    const color=relationColors[link.type];
    typeButton.style.cssText+=";color:color-mix(in srgb,"+color+" 75%,CanvasText);background:color-mix(in srgb,"+color+" 14%,Canvas);border-color:"+color+"66";
    const more=btnWB(row,"⋯",()=>menuAt(more,[
      ["AI 辨析",()=>compare(link)],
      ["编辑关联说明",()=>{
        const {body,close}=layer(doc,"关联说明 · "+other.word,true);
        const note=nodeWB(body,"textarea");note.rows=6;note.value=link.note;
        note.maxLength=10000;
        note.style.width="100%";
        btnWB(body,"保存",async()=>{await editVocabularyRelation(store,link,{note:note.value});close();});
        note.focus();
      }],
      ["解除关联",()=>removeVocabularyRelation(store,link)]
    ]));
    more.title="更多操作";
  }
  bindRelationDrag(list,rows,(source,target,after)=>moveVocabularyRelation(store,entry.relationId,source,target,after));
}
