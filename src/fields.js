// All views write through the store queue. The desk may supply an optimistic check.
function saveVocabularyField(store,id,field,value,options={}){
  return store.update(data=>{
    const item=data.entries.find(row=>row.id===id);
    if(options.canSave && !options.canSave(item))return false;
    if(!item){
      if(options.required)throw Error("Entry removed");
      return;
    }
    if(field==="meaning")item.edited=true;
    else if(item[field]===value)return;
    item[field]=value;
    item.updatedAt=Date.now();
  });
}
function setVocabularyMastered(store,ids,mastered){
  return store.update(data=>{
    const stamp=Date.now();
    for(const item of data.entries)if(ids.has(item.id)){
      if(item.mastered===mastered)continue;
      item.updatedAt=stamp;
      item.mastered=mastered;
      if(!getPref("masteryTagEnabled"))continue;
      if(!mastered){
        if(getPref("masteryTagRemove")&&item.autoMasteryTagIds?.length){
          item.tagIds=(item.tagIds??[]).filter(id=>!item.autoMasteryTagIds.includes(id));
          delete item.autoMasteryTagIds;
        }
        continue;
      }
      initTags(data);
      const name=getPref("masteryTagName").trim()||"已掌握";
      let tag=data.tags.find(tag=>wbKey(tag.name)===wbKey(name));
      if(!tag){
        tag={id:wbId(),name,group:"",...standard("#229969","none")};
        data.tags.push(tag);
      }
      const ids=item.tagIds??[];
      if(!ids.includes(tag.id)){
        item.autoMasteryTagIds??=[];
        item.autoMasteryTagIds.push(tag.id);
      }
      const others=ids.filter(id=>id!==tag.id);
      item.tagIds=getPref("masteryTagPosition")==="last"?[...others,tag.id]:[tag.id,...others];
    }
  });
}
function wbDraftState(){
  return {errors:new Set(),saves:new Map(),drafts:new Map(),timers:new Map()};
}
const wbFieldMethods={
  clearSupplementTimer(id,state){
    if(!state.timers.has(id))return;
    this.doc.defaultView?.clearTimeout(state.timers.get(id));
    state.timers.delete(id);
  },
  wbChanged(id,field,text){
    const state=this.supplementEditors[field];
    state.errors.delete(id);
    state.drafts.set(id,text);
    this.clearSupplementTimer(id,state);
    const win=this.doc.defaultView;
    if(win)state.timers.set(id,win.setTimeout(()=>this.saveSupplement(id,field),600));
    this.renderSupplementStatus(id,field);
  },
  saveSupplement(id,field){
    const bucket=this.supplementEditors[field];
    this.clearSupplementTimer(id,bucket);
    if(bucket.saves.has(id))return bucket.saves.get(id);
    if(!bucket.drafts.has(id))return Promise.resolve();
    bucket.errors.delete(id);
    // A blur, switch or explicit flush needs the latest revision, not just the first write.
    const drain=async()=>{
      while(bucket.drafts.has(id)){
        const revision=bucket.drafts.get(id);
        try{
          const options=this.wbWriteOptions?.(id,field)??{required:true};
          const saved=await saveVocabularyField(this.store,id,field,revision,options);
          if(saved===false)throw Error("Entry changed");
          this.wbWritten?.(id,field,revision);
        }catch{
          if(bucket.drafts.has(id))bucket.errors.add(id);
          return;
        }
        if(bucket.drafts.get(id)===revision)bucket.drafts.delete(id);
        if(bucket.timers.has(id))return;
      }
    };
    const job=drain().finally(()=>{
      bucket.saves.delete(id);
      this.renderSupplementStatus(id,field);
      if(bucket.drafts.has(id)&&!bucket.errors.has(id)&&!bucket.timers.has(id))this.saveSupplement(id,field);
    });
    bucket.saves.set(id,job);
    this.renderSupplementStatus(id,field);
    return job;
  },
  async wbFlushFields(id){
    const fields=["forms","note"];
    await Promise.all(fields.map(name=>this.saveSupplement(id,name)));
    for(const name of fields){
      const state=this.supplementEditors[name];
      if(state.drafts.has(id)||state.errors.has(id))throw Error(vt(name+"-error"));
    }
  },
  supplementValue(entry,field,fallback){
    if(field!=="forms")return entry[field]??"";
    return entry.forms??fallback??vocabularyEntryReading(entry,this.meaning(entry)).forms??"";
  },
  renderSupplementStatus(id,field){
    const ui=this.supplementUI;
    if(!this.alive||ui?.field!==field||ui.id!==id)return;
    const state=this.supplementEditors[field];
    const failed=state.errors.has(id),pending=state.saves.has(id),dirty=state.drafts.has(id);
    ui.meta.hidden=ui.input.hidden && !(failed||pending||dirty);
    ui.retry.hidden=!failed;
    ui.status.textContent=vt(failed?field+"-error":pending?"note-saving":dirty?"note-unsaved":"note-saved");
  }
};
