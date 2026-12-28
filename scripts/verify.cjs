const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const inventory=require("../resources.json");
for(const [file,expected] of Object.entries(inventory)){
 const data=fs.readFileSync(path.join(__dirname,"..",file),"utf8").replaceAll("\r\n","\n");
 if(crypto.createHash("sha256").update(data).digest("hex")!==expected)throw Error("Resource changed: "+file);
}
