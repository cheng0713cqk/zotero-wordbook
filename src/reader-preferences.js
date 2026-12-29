// Wordbook module: extras
const toastClosers=new Set();
function offerUndo(doc,label,restore,status){
  const toast=el(doc,"div","zvb-undo",label);
  toast.style.cssText="position:fixed;bottom:28px;left:50%;transform:translateX(-50%);background:#233247;color:white;z-index:2147483647;border-radius:8px;padding:10px 16px;font:14px system-ui";
  const undo=el(doc,"button","",tr("撤销","Undo"));
  undo.style.cssText="margin-inline-start:14px;color:#9cdbff;border:0;background:none;cursor:pointer";
  if(restore)toast.append(undo);
  else toast.setAttribute("role","status");
  (doc.body||doc.documentElement).append(toast);
  const close=()=>{toast.remove();toastClosers.delete(close);clearTimeout(timer);doc.defaultView?.removeEventListener("unload",close);};
  const timer=setTimeout(close,5000);
  toastClosers.add(close);doc.defaultView?.addEventListener("unload",close,{once:true});
  undo.onclick=async()=>{
    undo.disabled=true;
    clearTimeout(timer);
    try{
      await restore();
      close();status?.();
    }catch(err){report(err);undo.disabled=false;Services.prompt.alert(doc.defaultView,vt("title"),vt("save-error"));}
  };
}
