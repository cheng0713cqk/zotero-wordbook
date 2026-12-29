const {sandbox,sample}=require('../tests/scenarios.cjs');
const api=sandbox(),db=sample(api,10000);
async function measure(label,fn){
  const t=performance.now(),result=await fn();
  console.log(label,Math.round(performance.now()-t),"ms");
  return result;
}
(async()=>{
  const store=new api.VocabularyStore({read:async()=>db,write:async (data,previous,encoded)=>encoded??JSON.stringify(data)});
  await measure("load 10k",()=>store.load());
  await measure("search/sort",()=>api.vocabularyView(db.entries,"sample",null,"all","word-asc"));
  await measure("filter 100 tags",()=>api.tagFiltered({data:db,tagFilter:{include:["t1"]}},db.entries));
  await measure("100 relation lookups / 20k edges",()=>db.entries.slice(0,100).map(e=>api.activeVocabularyRelations(db,e)));
  const small=sample(api,1000);
  await measure("graph data 1k",()=>api.vocabularyGraphData(small,small.entries[0],true));
  await measure("edit one",()=>store.update(d=>d.entries[0].note="test"));
  const trash=await measure("trash 500",()=>api.removeVocabularyEntries(store,new Set(db.entries.slice(0,500).map(e=>e.id))));
  await measure("restore 500",()=>api.restoreVocabularyEntries(store,new Set(trash)));
})().catch(e=>{console.error(e);process.exitCode=1});
