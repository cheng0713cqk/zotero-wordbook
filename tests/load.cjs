const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=(...p)=>fs.readFileSync(path.join(...p),"utf8");
function assemble(){
  const order=JSON.parse(read(root,"src/order.json"));
  const parts=new Map();
  for(const file of order){
    const body=read(root,"src",file)
      .replace("/*messages*/",()=>read(root,"locale/messages.json"))
      .replace(/\/\*css:(\w+)\*\//g,(_,k)=>String.fromCharCode(96)+read(root,"styles",k+".css")+String.fromCharCode(96));
    parts.set(file,body);
  }
  return {order,parts,manifest:JSON.parse(read(root,"addon/manifest.json"))};
}
module.exports={assemble,read,root};
