// Lives inside mountDesk. One draft queue per field survives detail redraws.
const deskFields={
  ...wbFieldMethods,doc,store,
  supplementEditors:{note:wbDraftState(),forms:wbDraftState(),meaning:wbDraftState()},
  baselines:new Map(),
  wbWriteOptions(id,field){
    const key=JSON.stringify([id,field]);
    return {required:true,canSave:row=>!!row && row[field]===this.baselines.get(key)};
  },
  wbWritten(id,field,text){
    this.baselines.set(JSON.stringify([id,field]),text);
  },
  renderSupplementStatus(id,field){
    if(closed)return;
    const state=this.supplementEditors[field];
    if(edit?.id===id && edit.field===field){
      edit.status.textContent=state.errors.has(id)?"保存失败":state.saves.has(id)?"保存中":state.drafts.has(id)?"自动保存":"已保存";
    }
    if(state.errors.has(id)){
      const {body,close}=layer(doc,"未覆盖词库，请复制草稿");
      n(body,"p","写入失败或内容已在其他窗口修改。请核对最新内容后再编辑。");
      const copy=n(body,"textarea","","width:100%;height:230px");
      copy.value=state.drafts.get(id)??"";
      const displayed=copy.value;
      b(body,"放弃这份草稿，读取词库内容",()=>{
        if(state.drafts.get(id)!==displayed || state.saves.has(id))return;
        this.clearSupplementTimer(id,state);
        state.drafts.delete(id);
        state.errors.delete(id);
        this.baselines.delete(JSON.stringify([id,field]));
        if(edit?.field===field && edit.id===id)edit.finish();
        else if(!edit)drawDetail();
        close();
      });
    }
  }
};
function flush(){edit?.finish();}
async function wbDeskBeforeSave(id,flushAll=true){
  if(flushAll||edit?.id===id)flush();
  const fields=Object.keys(deskFields.supplementEditors);
  await Promise.all(fields.map(field=>deskFields.saveSupplement(id,field)));
  if(fields.some(field=>deskFields.supplementEditors[field].drafts.has(id)))
    throw Error("词条仍有未保存内容，请先处理草稿。");
}
function editor(parent,item,field,label){
  const id=item.id, slot=JSON.stringify([id,field]);
  const state=deskFields.supplementEditors[field];
  const box=n(parent,"div");
  box.className="editor";
  box.tabIndex=0;
  box.dataset.edit=field;
  const current=()=>data.entries.find(row=>row.id===id)??item;
  const value=()=>state.drafts.get(id)??deskFields.supplementValue(current(),field,field==="forms"?info(current()).forms:"");
  const show=()=>{
    box.replaceChildren();
    const initial=value();
    const display=(node,text)=>text?renderDictionaryMarkdown(node,text):n(node,"small","点击填写"+label);
    if(field==="meaning"&&!state.drafts.has(id))renderVocabularyGloss(box,info(current()),display);
    else display(box,initial);
  };
  show();
  box.onkeydown=ev=>{if(ev.target===box && ev.key==="Enter")box.click();};
  box.onclick=()=>{
    if(box.querySelector("textarea"))return;
    flush();
    box.replaceChildren();
    const head=line(box);
    n(head,"strong",item.word+" · "+label,"flex:1");
    const status=n(head,"small",state.errors.has(id)?"保存失败":"自动保存");
    const area=n(box,"textarea");
    if(field!=="forms")area.maxLength=field==="note"?10000:100000;
    area.value=value();
    if(!state.drafts.has(id))deskFields.baselines.set(slot,current()[field]);
    const resize=()=>{
      area.style.height="auto";
      area.style.height=Math.max(140,6+area.scrollHeight)+"px";
    };
    const session={id,field,status,finish(){
      if(edit!==session)return;
      edit=null;
      box.classList.remove("focusEdit");
      const pending=deskFields.saveSupplement(id,field);
      show();
      pending.then(()=>{if(!closed&&!edit)drawDetail();});
    }};
    edit=session;
    head.onmousedown=ev=>ev.preventDefault();
    const zoom=b(head,"放大",()=>{
      zoom.textContent=box.classList.toggle("focusEdit")?"还原":"放大";
      area.focus();
      resize();
    });
    b(head,"完成",session.finish);
    area.oninput=()=>{
      resize();
      deskFields.wbChanged(id,field,area.value);
    };
    area.onblur=()=>{if(!box.classList.contains("focusEdit"))session.finish();};
    area.onkeydown=ev=>{if(ev.key==="Escape"){ev.stopPropagation();session.finish();}};
    resize();
    area.focus();
  };
}
