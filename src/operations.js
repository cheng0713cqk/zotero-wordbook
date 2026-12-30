// Operations on version-1 records. Word IDs, source locations and relation IDs are separate.
function normalizeVocabularyLanguage(raw){
  const [lang,variant]=raw.trim().toLowerCase().split(/[-_]/);
  if(!lang || lang==="und")return "auto";
  if(lang==="zh"){
    if(["hant","tw","mo","hk"].includes(variant))return "zh-Hant";
    if(["hans","cn","sg"].includes(variant))return "zh-Hans";
  }
  return lang;
}
function findVocabularyEntry(items,word,locale,ref){
  const key=wordKey(word,""),lang=normalizeVocabularyLanguage(locale);
  let local,count=0;
  for(const row of items){
    if(wordKey(row.word,"")!==key)continue;
    const actual=normalizeVocabularyLanguage(row.resolvedLanguage||row.language);
    if(lang===actual)return row;
    if(ref && [lang,actual].includes("auto") && row.sources.some(s=>inVocabularyPaper(s,ref))){
      local=row;
      count++;
    }
  }
  if(count===1)return local;
}
function wbEnrichSource(item,ref,meaning){
  if(!meaning)return;
  const saved=ref.meaning;
  if(!saved){ref.meaning=meaning;return;}
  if(item.edited || vocabularyReadingContent(item.word,saved).forms)return;
  const addition=vocabularyReadingContent(item.word,meaning).forms;
  if(!addition)return;
  const combined=[saved.trimEnd(),addition].join("\n\n");
  if(combined.length>100000 || !vocabularyReadingContent(item.word,combined).forms)return;
  ref.meaning=combined;
  if(item.meaning===saved)item.meaning=combined;
}
function collectWord(data,input,stamp){
  const language=normalizeVocabularyLanguage(input.language);
  const {word,source,meaning}=input;
  let item=findVocabularyEntry(data.entries,word,language,input.paper??source);
  if(!item){
    item={word:word.trim().normalize(),language,id:wordKey(word,language),sources:[],
      createdAt:stamp,edited:false,mastered:false,meaning};
    data.entries.unshift(item);
  }else if(language!=="auto" && normalizeVocabularyLanguage(item.language)==="auto"){
    item.resolvedLanguage=language;
  }
  const location=sourceKey(source);
  const previous=item.sources.find(ref=>sourceKey(ref)===location);
  if(previous)wbEnrichSource(item,previous,meaning);
  else item.sources.push({...cloneVocabulary(source),meaning});
  if(!item.edited && !item.meaning && meaning)item.meaning=meaning;
  item.updatedAt=stamp;
  return item;
}
const vocabularyRelationTypes={family:"同词族",confusable:"易混词",synonym:"近义词",antonym:"反义词",custom:"自定义"};
function vocabularyRelationKey(a,b,type){
  return JSON.stringify(a<b?[a,b,type]:[b,a,type]);
}
function validateVocabularyRelations(entries,trash,relations){
  const ids=new Set(),pairs=new Set();
  function register({relationId:id}){
    if(id===undefined)return;
    wbCheck(text3(id,128)&&id.length&&!ids.has(id),"relation ID");
    ids.add(id);
  }
  entries.forEach(register);
  trash.forEach(row=>register(row.entry));
  wbCheck(Array.isArray(relations),"relations");
  for(const link of relations){
    wbCheck(record(link),"relation");
    const {a,b,type,note}=link;
    wbCheck(a!==b&&ids.has(a)&&ids.has(b)&&text3(note,10000)&&
      typeof type==="string"&&Object.hasOwn(vocabularyRelationTypes,type),"relation");
    const signature=vocabularyRelationKey(a,b,type);
    if(pairs.has(signature))throw Error("Duplicate vocabulary relation");
    pairs.add(signature);
  }
}
function activeVocabularyRelations(data,entry){
  const id=entry.relationId;
  if(!id)return [];
  const rows=new Map(data.entries.map(row=>[row.relationId,row]));
  if(!rows.has(id))return [];
  return (data.relations??[]).flatMap(link=>{
    const peer=link.a===id?link.b:link.b===id?link.a:null;
    const other=peer&&rows.get(peer);
    return other?[{other,link}]:[];
  }).sort((a,b)=>{
    const rank=row=>row.link[relationRankKey(row.link,id)]??Infinity;
    return rank(a)-rank(b)||a.other.word.localeCompare(b.other.word);
  });
}
function wbSameLink(edge,target){
  return edge.type===target.type && ((edge.a===target.a && edge.b===target.b)||(edge.a===target.b && edge.b===target.a));
}
function addVocabularyRelation(store,from,to,type,note="",position){
  if(!Object.hasOwn(vocabularyRelationTypes,type))throw Error("请选择关系类型。");
  return store.update(db=>{
    const ids=[from,to].map(key=>db.entries.find(item=>item.id===key));
    if(from===to||ids.includes(undefined))throw Error("请选择一个仍在词库中的其他词条。");
    const [a,b]=ids.map(row=>row.relationId??=wbId());
    const links=db.relations??=[];
    const link={type,a,b,note:note.trim().slice(0,10000)};
    if(links.some(edge=>wbSameLink(edge,link)))throw Error("这两个词条已经有同类型的关联。");
    for(const owner of [a,b]){
      const ordered=orderedRelations(db,owner);
      const index=owner===a&&position?ordered.findIndex(edge=>wbSameLink(edge,position.link)):-1;
      if(index<0)ordered.push(link);
      else ordered.splice(index+Number(!!position.after),0,link);
      saveRelationOrder(owner,ordered);
    }
    links.push(link);
  });
}
function removeVocabularyRelation(store,link){
  return store.update(db=>{db.relations=(db.relations??[]).filter(edge=>!wbSameLink(edge,link));});
}
function trashVocabularyEntry(data,entry){
  const id=wbId();
  (data.trash??=[]).push({entry,id,deletedAt:Date.now()});
  return id;
}
function removeVocabularyEntries(store,ids,required=false){
  return store.update(db=>{
    const moved=[];
    db.entries=db.entries.filter(row=>{
      if(!ids.has(row.id))return true;
      moved.push(trashVocabularyEntry(db,row));
      return false;
    });
    if(!moved.length&&required)throw Error("Entry removed");
    return moved;
  });
}
function restoreVocabularyEntries(store,selection){
  return store.update(db=>{
    const taken=new Set(db.entries.map(row=>row.id)),restored=[],conflicts=[],left=[];
    for(const row of db.trash??[]){
      if(selection.has(row.id)){
        const item=row.entry;
        if(!taken.has(item.id)){
          restored.push(item);
          taken.add(item.id);
          continue;
        }
        conflicts.push(item.word);
      }
      left.push(row);
    }
    db.entries=restored.concat(db.entries);
    db.trash=left;
    return {conflicts,count:restored.length};
  });
}
function deleteVocabularyTrash(store,selection){
  return store.update(db=>{
    const gone=new Set();
    db.trash=(db.trash??[]).filter(({id,entry})=>{
      if(!selection.has(id))return true;
      if(entry.relationId)gone.add(entry.relationId);
      return false;
    });
    if(gone.size)db.relations=(db.relations??[]).filter(edge=>![edge.a,edge.b].some(id=>gone.has(id)));
  });
}
function restoreConflictMessage(names){
  return tr("词库中已有这些词条，已保留在回收站：","These entries already exist and remain in the trash: ")+names.join("、");
}
async function undoTrash(doc,store,items){
  const {conflicts,count}=await restoreVocabularyEntries(store,new Set(items));
  if(conflicts.length)Services.prompt.alert(doc.defaultView,tr("恢复词条","Restore entries"),restoreConflictMessage(conflicts));
  return Boolean(count);
}
function exportVocabularyForAnki(data,snapshotLabel="Web snapshot"){
  const lines=["#separator:Tab","#html:true","#notetype:Basic","#tags:zotero::vocabulary","#columns:Front\tBack"];
  const escapes={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;","\t":"&#9;"};
  const plain=value=>String(value).replace(/[&<>"'\t]/g,key=>escapes[key]).replace(/\r\n|[\r\n\u2028\u2029]/g,"<br>");
  const gloss=text=>"<div>"+dictionaryMarkdownHTML(text).replace(/['\t]/g,key=>escapes[key])
    .replace(/\r\n|[\r\n\u2028\u2029]/g,"&#10;")+"</div>";
  for(const item of data.entries){
    const front="<div>"+plain(item.word)+"</div><small>"+plain(item.language)+"</small>";
    const blocks=[gloss(item.meaning)];
    for(const ref of item.sources){
      const page=ref.kind==="snapshot"?snapshotLabel:(ref.pageLabel||ref.pageIndex+1);
      let context="";
      if(ref.meaning && ref.meaning!==item.meaning && !item.edited)context+=gloss(ref.meaning);
      if(ref.sentence)context+="<blockquote>"+plain(ref.sentence)+"</blockquote>";
      blocks.push(context+"<div><small>"+plain(ref.title)+" · "+plain(page)+"</small></div>");
    }
    lines.push(front+"\t"+blocks.join("<br>"));
  }
  return lines.join("\n")+"\n";
}

function relationRankKey(link,owner){
  return link.a===owner?"orderA":"orderB";
}
function orderedRelations(db,owner){
  // Include hidden peers so restoring a trashed word restores its position.
  const entries=db.entries.concat((db.trash??[]).map(row=>row.entry));
  return activeVocabularyRelations({entries,relations:db.relations},{relationId:owner}).map(row=>row.link);
}
function saveRelationOrder(owner,links){
  links.forEach((link,index)=>{link[relationRankKey(link,owner)]=index;});
}
function moveVocabularyRelation(store,owner,source,target,after){
  return store.update(db=>{
    const links=orderedRelations(db,owner);
    const from=links.findIndex(link=>wbSameLink(link,source));
    if(from<0||wbSameLink(source,target))return;
    const [moved]=links.splice(from,1);
    const to=links.findIndex(link=>wbSameLink(link,target));
    if(to<0)return;
    links.splice(to+Number(after),0,moved);
    saveRelationOrder(owner,links);
  });
}
function editVocabularyRelation(store,original,changes){
  return store.update(db=>{
    const current=db.relations.find(link=>wbSameLink(link,original));
    if(!current||current.note!==original.note)throw Error("关联已变化，请重新打开。");
    const type=changes.type??current.type;
    if(!Object.hasOwn(vocabularyRelationTypes,type))throw Error("无效的关系类型。");
    if(db.relations.some(link=>link!==current&&wbSameLink(link,{...current,type})))
      throw Error("这两个词条已经有同类型的关联。");
    current.type=type;
    if(changes.note!==undefined)current.note=changes.note.trim().slice(0,10000);
  });
}
