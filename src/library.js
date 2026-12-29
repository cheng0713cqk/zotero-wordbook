// Read-only queries shared by list, detail, statistics and review.
function inVocabularyPaper(ref,paper) {
  if (!paper || paper.libraryID!==ref.libraryID) return false;
  return paper.attachmentKey===ref.attachmentKey || Boolean(paper.siblingKeys?.includes(ref.attachmentKey));
}
function vocabularyMeaning(item,paper) {
  if (!paper || item.edited) return item.meaning;
  let related;
  for (const ref of item.sources) {
    if (!ref.meaning?.trim() || !inVocabularyPaper(ref,paper)) continue;
    if (ref.attachmentKey===paper.attachmentKey) return ref.meaning;
    related??=ref.meaning;
  }
  return related??item.meaning;
}
function filterVocabulary(items,input,paper) {
  const needle=input.trim().toLocaleLowerCase();
  const match=text=>text?.toLocaleLowerCase().includes(needle);
  return items.filter(item=>{
    if (paper && !item.sources.some(ref=>inVocabularyPaper(ref,paper))) return false;
    if (!needle) return true;
    if ([item.word,item.meaning,item.note,item.forms].some(match)) return true;
    return item.sources.some(ref=>match(ref.meaning)||match(ref.title));
  });
}
const sidebarSortOptions=["newest","oldest","updated-desc","updated-asc","word-asc","word-desc",
  "pos-asc","pos-desc","papers-desc","papers-asc","sources","sources-asc"];

function vocabularyView(items,input,paper,mode,order) {
  let result=filterVocabulary(items,input,paper);
  if (mode!=="all") result=result.filter(row=>row.mastered===(mode==="mastered"));
  const field=order.split("-")[0];
  const ascending=order==="oldest"||order.endsWith("-asc");
  const value=row=>{
    switch(field){
      case "word": return row.word;
      case "pos": return vocabularyEntryReading(row,vocabularyMeaning(row,paper)).partOfSpeech;
      case "updated": return row.updatedAt??row.createdAt;
      case "papers": return new Set(row.sources.map(ref=>JSON.stringify([ref.libraryID,ref.attachmentKey]))).size;
      case "sources": return row.sources.length;
      default: return row.createdAt;
    }
  };
  const values=new Map(result.map(row=>[row,value(row)]));
  return result.sort((left,right)=>{
    const a=values.get(left),b=values.get(right);
    const comparison=typeof a==="number"?a-b:a.localeCompare(b,undefined,{sensitivity:"base"});
    return comparison*(ascending?1:-1)||right.createdAt-left.createdAt||left.id.localeCompare(right.id);
  });
}
function vocabularySourceGroups(refs,paper) {
  const groups=new Map();
  for (const ref of refs) {
    const current=inVocabularyPaper(ref,paper);
    const id=current && paper.parentKey ? paper.parentKey : ref.attachmentKey;
    const key=JSON.stringify([ref.libraryID,id]);
    if (!groups.has(key)) groups.set(key,{current,key,sources:[]});
    groups.get(key).sources.push(ref);
  }
  return Array.from(groups.values()).sort((l,r)=>+r.current-+l.current);
}
function validateReviewSessions(list) {
  if (list===undefined) return;
  if (!Array.isArray(list)||list.length>256) throw Error("Invalid review sessions");
  const scopes=new Set();
  const valid=(value,max)=>text3(value,max) && value.length>0;
  const reject=()=>{throw Error("Invalid review session");};
  for (const state of list) {
    if (!record(state)) reject();
    const {id,scope,ids,again,index,updatedAt}=state;
    if (!valid(id,128)||!valid(scope,256)||scopes.has(scope)) reject();
    if (!Array.isArray(ids)||ids.length>100000||!Array.isArray(again)) reject();
    if (!integer(index)||index>ids.length||!integer(updatedAt)) reject();
    const pool=new Set(ids);
    if (pool.size!==ids.length||ids.some(key=>!valid(key,1024))) reject();
    if (new Set(again).size!==again.length||again.some(key=>!pool.has(key))) reject();
    scopes.add(scope);
  }
}
function resumableReview(state,items) {
  if (!state) return;
  const visible=new Set(items.map(row=>row.id));
  const ids=[], again=[];
  let index=0;
  state.ids.forEach((key,i)=>{
    if (!visible.has(key)) return;
    ids.push(key);
    if (i<state.index) ++index;
  });
  if (index===ids.length) return;
  for(const key of state.again) if(visible.has(key)) again.push(key);
  return {...state,ids,index,again};
}
function wbReviewCommit(data,progress,bases) {
  const records=data.reviewSessions??[];
  const current=records.find(row=>row.scope===progress.scope);
  if (current?.id===progress.id) {
    const answered=new Set(current.ids.slice(0,current.index));
    for (let i=progress.index;i<progress.ids.length;i++) if (answered.has(progress.ids[i])) return false;
  } else if (!bases.has(progress.id) || bases.get(progress.id)!==current?.id) return false;
  const retained=records.filter(row=>row!==current);
  if (progress.ids.length>progress.index) retained.push(progress);
  if (!retained.length) delete data.reviewSessions;
  else data.reviewSessions=retained.sort((l,r)=>r.updatedAt-l.updatedAt).slice(0,256);
  return true;
}
