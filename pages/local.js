'use strict';
// Remind on the first change, then weekly if the profile changed since export.
// Browsers can report a download request but cannot confirm the user saved it.
(()=>{
  if(exampleMode)return;
  const key=KEY+'.backup';
  const week=7*86400000;
  let last=0,dirty=state.entries.length>0;
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(Number.isFinite(saved?.last)){last=saved.last;dirty=saved.dirty;}
  }catch{}
  function refresh(){
    const elapsed=Date.now()-last;
    $('backupReminder').hidden=!(dirty && (!last||elapsed>=week||elapsed<0));
  }
  function remember(){
    try{localStorage.setItem(key,JSON.stringify({last,dirty}));}catch{}
    refresh();
  }
  window.localProfileChanged=()=>{dirty=true;remember();};
  $('localBackup').onclick=()=>$('exportJson').click();
  $('localImport').onclick=()=>$('importButton').click();
  $('exportJson').addEventListener('click',()=>{
    last=Date.now();
    dirty=false;
    remember();
  });
  document.addEventListener('visibilitychange',refresh);
  refresh();
})();
