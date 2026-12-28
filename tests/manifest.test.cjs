const test=require("node:test"),assert=require("node:assert/strict");
const {assemble}=require("./load.cjs");
test("Zotero local install requires ID, update URL and compatibility range",()=>{
  const {manifest}=assemble(), app=manifest.applications.zotero;
  assert.match(manifest.version,/^\d+\.\d+\.\d+$/);
  assert.equal(app.id,"wordbook@local.zotero");
  assert.equal(new URL(app.update_url).href,"https://wordbook.invalid/updates.json");
  assert.equal(app.strict_min_version,"10.0");
  assert.equal(app.strict_max_version,"11.*");
});
