// Version 1 on disk remains readable by the previous installation.
const cloneVocabulary = value => JSON.parse(JSON.stringify(value));
const record = v => v!==null && typeof v==="object" && !Array.isArray(v);
const integer = n => Number.isSafeInteger(n) && n>=0;
const text3 = (s,limit) => typeof s==="string" && s.length<=limit;

function wordKey(term,language) {
  let name=term.trim().normalize();
  if (!/^[A-Z][A-Z]+$/.test(name)) name=name.toLowerCase();
  return JSON.stringify([name,language]);
}
function sourceKey(location) {
  const {libraryID,attachmentKey,kind,pageIndex,rects,from,to,position,byPosition}=location;
  const key=[libraryID,attachmentKey];
  if (kind==="snapshot") key.push(snapshotPosition(position));
  else if(kind==="indexed")key.push("indexed",location.match,location.sentence);
  else if (byPosition) key.push(pageIndex,rects);
  else key.push(pageIndex,from,to);
  return JSON.stringify(key);
}
function wbCheck(condition,field) {
  if (!condition) throw new Error("Invalid vocabulary "+field);
}
function wbCheckSources(locations) {
  const seen=new Set();
  for (const loc of locations) {
    wbCheck(record(loc) && integer(loc.libraryID) && text3(loc.attachmentKey,64) && loc.attachmentKey &&
      text3(loc.title,10000) && text3(loc.sentence,100000) &&
      (loc.meaning===undefined || text3(loc.meaning,100000)),"source");
    if(loc.kind==="indexed"){
      wbCheck(text3(loc.match,256)&&loc.match.trim()&&loc.sentence.includes(loc.match)&&loc.pageLabel==="PDF","indexed source");
    }
    else if (loc.kind==="snapshot") wbCheck(snapshotPosition(loc.position),"source");
    else {
      const bounds=loc.rects;
      wbCheck([undefined,"pdf"].includes(loc.kind) && integer(loc.pageIndex) &&
        text3(loc.pageLabel,128) && integer(loc.from) && integer(loc.to) && loc.from<loc.to,"source");
      wbCheck(Array.isArray(bounds) && bounds.length && bounds.every(box=>
        Array.isArray(box) && box.length===4 && box.every(Number.isFinite)),"source");
    }
    const key=sourceKey(loc);
    if (seen.has(key)) throw Error("Duplicate vocabulary source");
    seen.add(key);
  }
}
function validateVocabularyEntries(rows) {
  const used=new Set();
  for (const item of rows) {
    wbCheck(record(item),"entry");
    const {word,language,id,sources,createdAt,updatedAt,edited,mastered,baseForm,resolvedLanguage}=item;
    wbCheck(text3(word,256) && word.trim() && text3(language,64) && text3(item.meaning,100000),"entry");
    wbCheck(!used.has(id) && id===wordKey(word,language) && integer(createdAt) && integer(updatedAt),"entry");
    wbCheck(typeof edited==="boolean" && typeof mastered==="boolean" && Array.isArray(sources) && sources.length,"entry");
    if (resolvedLanguage!==undefined) wbCheck(resolvedLanguage && text3(resolvedLanguage,64),"entry");
    if (item.note!==undefined) wbCheck(text3(item.note,100000),"entry");
    if(item.forms!==undefined)wbCheck(typeof item.forms==="string","forms");
    if(item.aiResults!==undefined){
      wbCheck(Array.isArray(item.aiResults),"AI results");
      const profiles=new Set();
      for(const result of item.aiResults){
        wbCheck(record(result)&&text3(result.id,128)&&result.id&&!profiles.has(result.id)
          &&text3(result.name,100)&&text3(result.model,256)&&text3(result.markdown,100000)&&integer(result.time),"AI result");
        profiles.add(result.id);
      }
      // The preview build kept the most recent result first. Fold once on load.
      if(item.aiResults.length){
        const initial=item.forms??vocabularyEntryReading(item).forms;
        item.forms=item.aiResults.reverse().reduce(joinAIForms,initial);
      }
      delete item.aiResults;
    }
    if (baseForm!==undefined && baseForm!=="") wbCheck(isVocabularyBaseForm(baseForm),"base form");
    used.add(id);
    wbCheckSources(sources);
  }
}
function parseVocabulary(raw) {
  if (raw?.version!==1 || !Array.isArray(raw.entries)) throw Error("Unsupported vocabulary file");
  const data=cloneVocabulary({trash:[],relations:[],...raw});
  validateVocabularyEntries(data.entries);
  wbCheck(Array.isArray(data.trash),"trash");
  const deleted=new Set();
  for (const row of data.trash) {
    wbCheck(record(row) && text3(row.id,128) && row.id && !deleted.has(row.id) && integer(row.deletedAt),"trash item");
    deleted.add(row.id);
    validateVocabularyEntries([row.entry]);
  }
  validateVocabularyRelations(data.entries,data.trash,data.relations);
  validateReviewSessions(data.reviewSessions);
  validateTags(data);
  return data;
}
