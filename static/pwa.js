'use strict';
(function(){
  const installButton=document.getElementById('installApp');
  const offlineStatus=document.getElementById('offlineStatus');
  let installPrompt=null;
  function updateConnection(){offlineStatus.hidden=navigator.onLine;}
  window.addEventListener('online',updateConnection);
  window.addEventListener('offline',updateConnection);
  updateConnection();
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    installPrompt=event;
    installButton.hidden=false;
  });
  installButton.addEventListener('click',async()=>{
    if(!installPrompt)return;
    const prompt=installPrompt;
    installPrompt=null;
    installButton.hidden=true;
    try{await prompt.prompt();await prompt.userChoice;}catch(err){console.warn('App installation was not completed.',err);}
  });
  window.addEventListener('appinstalled',()=>{installPrompt=null;installButton.hidden=true;});
  if('serviceWorker' in navigator&&window.isSecureContext&&/^https?:$/.test(location.protocol)){
    window.addEventListener('load',()=>{
      navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(error=>console.warn('Offline support could not be registered.',error));
    });
  }
})();
