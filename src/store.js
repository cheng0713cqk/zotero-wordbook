// Serial journal for the existing JSON format. Readers see only committed data.
class VocabularyStore {
  #io;
  #watchers = new Set();
  #ready;
  #encoded;
  queue = Promise.resolve();
  data = {entries: [], relations: [], trash: [], version: 1};
  error;

  constructor(adapter) { this.#io = adapter; }
  snapshot() { return this.#encoded ? JSON.parse(this.#encoded) : cloneVocabulary(this.data); }
  subscribe(fn) {
    this.#watchers.add(fn);
    return () => this.#watchers.delete(fn);
  }
  #publish(problem) {
    this.error = problem;
    for (const fn of [...this.#watchers]) {
      try { fn(); } catch (e) { if (typeof report === "function") report(e); }
    }
  }
  #serialize(operation) {
    const job = this.queue.then(operation);
    this.queue = job.then(() => {}, () => {});
    return job;
  }
  load() {
    return this.#ready ??= Promise.resolve().then(async () => {
      try {
        const input = await this.#io.read();
        this.data = parseVocabulary(input === undefined ? {entries:[],version:1} : input);
        this.#encoded=JSON.stringify(this.data);
      } catch (failure) {
        this.#ready = undefined;
        this.#publish(failure);
        throw failure;
      }
      this.#publish();
    });
  }
  retry() {
    return this.#serialize(() => {
      this.#ready = undefined;
      return this.load();
    });
  }
  get backupError(){return this.#io.backupError;}
  listBackups(){return this.#io.list();}
  backup(){
    return this.#serialize(async()=>{
      await this.load();
      return this.#io.snapshotFile(this.#encoded,"manual");
    });
  }
  restore(name,confirm){
    return this.#serialize(async()=>{
      try{await this.load();}catch{/* A damaged primary can be recovered from a validated snapshot. */}
      const restored=await this.#io.restore(name,confirm);
      if(!restored)return false;
      this.data=restored;
      this.#encoded=JSON.stringify(restored);
      this.#ready=Promise.resolve();
      this.generation=(this.generation||0)+1;
      if(typeof clearAIJobs==="function")clearAIJobs();
      this.#publish();
      return true;
    });
  }
  update(edit) {
    const generation=this.generation;
    return this.#serialize(async () => {
      if(generation!==this.generation)throw Error("词库已恢复，请重新操作。");
      await this.load();
      const next = this.snapshot();
      const output = await edit(next);
      const checked = parseVocabulary(next);
      const encoded=JSON.stringify(checked);
      if (this.#encoded !== encoded) {
        try { await this.#io.write(checked,this.data,encoded); }
        catch (problem) { this.#publish(problem); throw problem; }
        this.data = checked;
        this.#encoded=encoded;
        this.#publish();
      }
      return output;
    });
  }
}

function vocabularyStoragePath() {
  return PathUtils.join(Zotero.DataDirectory.dir, "zotero-wordbook.json");
}

function wordbookDisk(path, fs) {
  const decode = async name => JSON.parse(await fs.readUTF8(name));
  const save = (value, options, encoded) => fs.writeUTF8(path, encoded??JSON.stringify(value), {
    tmpPath: path + ".tmp", ...options
  });
  const dir=path.slice(0,-"zotero-wordbook.json".length)+"wordbook-backups";
  const valid=/^(auto|manual|before|damaged)-(\d{13})-[a-z0-9]+\.json$/;
  const file=name=>PathUtils.join(dir,name);
  async function list(){
    const names=await fs.exists(dir)?(await fs.getChildren(dir)).map(p=>PathUtils.filename(p))
      .filter(n=>valid.test(n)).sort((a,b)=>Number(b.split("-")[1])-Number(a.split("-")[1])):[];
    if(await fs.exists(path+".bak"))names.push(".bak");
    return names;
  }
  async function snapshotFile(text,kind){
    await fs.makeDirectory(dir,{ignoreExisting:true});
    const name=kind+"-"+Date.now()+"-"+Math.random().toString(36).slice(2)+".json";
    const dest=file(name);
    await fs.writeUTF8(dest,text,{tmpPath:dest+".tmp",noOverwrite:true});
    if(await fs.readUTF8(dest)!==text){
      await fs.remove(dest);
      throw Error("备份校验失败");
    }
    return name;
  }
  let nextCheck=0;
  async function rotate(previous){
    if(!getPref("backupEnabled")||Date.now()<nextCheck||!previous?.entries)return;
    const autos=(await list()).filter(n=>n.startsWith("auto-"));
    const interval=Math.max(1,getPref("backupDays"))*86400000;
    const last=Number(autos[0]?.split("-")[1]||0);
    if(Date.now()-last>=interval&&(previous.entries.length||previous.trash?.length||previous.tags?.length)){
      autos.unshift(await snapshotFile(JSON.stringify(previous),"auto"));
    }
    const keep=Math.max(1,getPref("backupKeep"));
    for(const old of autos.slice(keep))await fs.remove(file(old));
    if(autos.length)nextCheck=Math.min(Date.now()+60000,Number(autos[0].split("-")[1])+interval);
  }
  return {
    list,snapshotFile,
    async restore(name,confirm){
      if(!(await list()).includes(name)||name.startsWith("damaged-"))throw Error("备份不存在或不可恢复");
      const checked=parseVocabulary(await decode(name===".bak"?path+".bak":file(name)));
      if(!confirm(checked))return;
      if(await fs.exists(path)){
        const raw=await fs.readUTF8(path);
        let kind="before";
        try{parseVocabulary(JSON.parse(raw));}catch{kind="damaged";}
        await snapshotFile(raw,kind);
      }
      await save(checked,{});
      return checked;
    },
    async read() {
      if (await fs.exists(path)) {
        const input = await decode(path);
        const oldTags = input?.entries?.some?.(item => item && Object.hasOwn(item, "technicalTerm"));
        const checked = parseVocabulary(input);
        if (oldTags) await save(checked, {backupFile:path+".pre-tags.bak"});
        return checked;
      }
      for (const suffix of [".bak", ".pre-tags.bak", ".tmp", ".import.tmp"]) {
        if (await fs.exists(path+suffix)) throw Error("Wordbook recovery required: "+path+suffix);
      }
      if((await list()).length)throw Error("未找到主词库，请在设置中从备份恢复。");
      const prior = path.slice(0,-"zotero-wordbook.json".length)+"style-vocabulary.json";
      if (!await fs.exists(prior)) return;
      const imported = parseVocabulary(await decode(prior));
      await save(imported,{noOverwrite:true});
      return imported;
    },
    async write(next,previous,encoded){
      try{
        await rotate(previous);
        this.backupError=null;
      }catch(err){
        this.backupError=err;
        if(typeof report==="function")report(err);
      }
      await save(next,{backupFile:path+".bak"},encoded);
    }
  };
}
let store2;
function getVocabularyStore() {
  if (!store2) store2 = new VocabularyStore(wordbookDisk(vocabularyStoragePath(), IOUtils));
  return store2;
}
