const vm=require("node:vm"),assert=require("node:assert/strict"),{DatabaseSync}=require("node:sqlite");
const {parts}=require("../tests/load.cjs").assemble();
const db=new DatabaseSync(":memory:");
db.exec("CREATE TABLE itemAnnotations(itemID INTEGER,parentItemID INTEGER);CREATE INDEX parent ON itemAnnotations(parentItemID);"+
  "CREATE TABLE items(itemID INTEGER PRIMARY KEY,dateAdded TEXT);CREATE TABLE deletedItems(itemID INTEGER PRIMARY KEY)");
const insert=db.prepare("INSERT INTO itemAnnotations VALUES(?,?)"),date=db.prepare("INSERT INTO items VALUES(?,?)");
const ids=Array.from({length:2000},(_,i)=>i+1);
const filler="Heat transfer was measured during the experiment. ".repeat(1200);
const data=ids.map(id=>filler+(id%4?"It calculates data.":"We calculate heat transfer.")+" "+id);
for(const id of ids)if(id%5===0)for(let j=0;j<25;j++){
  insert.run(id*25+j,id);date.run(id*25+j,"2025-01-01");
}
let reads=0,batches=0;
const items=ids.map(id=>({id,isPDFAttachment:()=>true,getField:k=>k==="date"?String(2025-Math.floor((id-1)/100)):"Paper "+id}));
const ctx={setTimeout,Zotero:{
  DB:{queryAsync:async(sql,args)=>{batches++;return db.prepare(sql).all(...args)}},
  FullText:{findItemsWithContent:async()=>ids,getItemCacheFile:a=>({path:a.id})},
  Items:{get:id=>items[id-1],getAsync:async ids=>ids.map(id=>items[id-1])},
  File:{getContentsAsync:async id=>{reads++;return data[id-1]}}
},getPref:()=>""};
vm.runInNewContext(parts.get("paper-rules.js")+parts.get("paper-search.js"),ctx);
(async()=>{
  for(const [policy,max,expected] of [["fallback",10,10],["fallback",0,100],["all",0,500]]){
    const times=[];
    for(let i=0;i<6;i++){
      reads=batches=0;
      let count=0;
      const start=performance.now(),yes=()=>true;
      const rows=await ctx.paperCandidates("calculate",{...ctx.defaultPaperRules(),policy},yes);
      await ctx.scanPapers(rows,ctx.paperPattern("calculate"),max,yes,()=>count++,()=>{},policy);
      if(i)times.push(performance.now()-start);
      assert.equal(count,expected);assert.equal(batches,5);assert.equal(reads,max?40:policy==="all"?2000:400);
    }
    console.log({policy,max,reads,expected,batches,medianMs:times.sort((a,b)=>a-b)[2]});
  }
  db.close();
})();
