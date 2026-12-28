// Serial journal for the existing JSON format. Readers see only committed data.
class VocabularyStore {
  #io;
  #watchers = new Set();
  #ready;
  queue = Promise.resolve();
  data = {entries: [], relations: [], trash: [], version: 1};
  error;

  constructor(adapter) { this.#io = adapter; }
  snapshot() { return cloneVocabulary(this.data); }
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
  update(edit) {
    return this.#serialize(async () => {
      await this.load();
      const next = this.snapshot();
      const output = await edit(next);
      const checked = parseVocabulary(next);
      if (JSON.stringify(this.data) !== JSON.stringify(checked)) {
        try { await this.#io.write(checked); }
        catch (problem) { this.#publish(problem); throw problem; }
        this.data = checked;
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
  const save = (value, options) => fs.writeUTF8(path, JSON.stringify(value), {
    tmpPath: path + ".tmp", ...options
  });
  return {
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
      const prior = path.slice(0,-"zotero-wordbook.json".length)+"style-vocabulary.json";
      if (!await fs.exists(prior)) return;
      const imported = parseVocabulary(await decode(prior));
      await save(imported,{noOverwrite:true});
      return imported;
    },
    write: next => save(next, {backupFile:path+".bak"})
  };
}
let store2;
function getVocabularyStore() {
  if (!store2) store2 = new VocabularyStore(wordbookDisk(vocabularyStoragePath(), IOUtils));
  return store2;
}
