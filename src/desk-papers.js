  settings.before(b(toolbar,"文献查词",()=>showPaperSearch()));
  function showPaperSearch(word){
    flush();
    openPaperDialog(doc,select,word);
  }
