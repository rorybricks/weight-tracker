'use strict';

window.setupPasskeys=function(api,run){
  const enabled=document.body.dataset.passkeys==='on';
  const supported=window.isSecureContext && !!window.PublicKeyCredential &&
    !!PublicKeyCredential.parseCreationOptionsFromJSON &&
    !!PublicKeyCredential.parseRequestOptionsFromJSON && !!PublicKeyCredential.prototype.toJSON;
  const login=$('passkeyLogin'), manager=$('passkeyManager'), list=$('passkeyList');
  const password=$('keyPassword'), name=$('keyName'), message=$('passkeyMessage');
  const help='Enter the server password to add or remove a passkey.';
  $('passkeyHelp').textContent=!enabled?t('Set TRACKER_ORIGIN to your public HTTPS address to enable passkeys.'):
    supported?t(help):t('Use a compatible browser over HTTPS to add a passkey.')+' '+t(help);
  $('passkeyControls').hidden=!enabled;
  name.parentElement.hidden=$('keyAdd').hidden=!supported;

  function notify(text=''){
    message.hidden=!text;
    message.textContent=t(text);
  }
  async function call(path,body){
    const result=await api('passkeys/'+path,body?'POST':'GET',body);
    if(result.code!==200){
      notify(result.json.error||'Passkey request failed. You can still use your password.');
      return null;
    }
    return result.json;
  }
  function perform(action,signIn=false){
    return run(async()=>{
      notify();
      try{return await action();}
      catch(error){
        notify(error.name==='NotAllowedError'?'Passkey request cancelled or unavailable.':
          'Passkey request failed. You can still use your password.');
        return false;
      }
    },signIn);
  }
  function takePassword(){
    const value=password.value;
    password.value='';
    return value;
  }
  async function refresh(){
    list.replaceChildren();
    const result=await call('list');
    if(!result||!manager.open)return;
    if(!result.keys.length)list.textContent=t('No passkeys registered.');
    for(const key of result.keys){
      const row=document.createElement('div'),button=document.createElement('button');
      row.className='key-row';
      button.type='button';
      button.className='small';
      button.textContent=t('Remove passkey');
      button.onclick=()=>{
        if(!password.reportValidity()||!confirm(t('Remove this passkey from Weight Tracker?')))return;
        perform(async()=>{
          if(await call('remove',{handle:key.handle,password:takePassword()})){
            notify('Passkey removed.');
            await refresh();
          }
        });
      };
      row.append(key.label,button);
      list.append(row);
    }
  }
  manager.ontoggle=()=>{
    if(manager.open&&enabled)perform(refresh);
    else{password.value='';list.replaceChildren();notify();}
  };
  $('passkeyForm').onsubmit=event=>{
    event.preventDefault();
    if(!supported)return;
    perform(async()=>{
      const options=await call('register/options',{label:name.value.trim(),password:takePassword()});
      if(!options)return;
      const credential=await navigator.credentials.create({
        publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)
      });
      if(await call('register/finish',credential.toJSON())){
        name.value='';
        notify('Passkey added.');
        await refresh();
      }
    });
  };
  login.onclick=()=>perform(async()=>{
    const options=await call('login/options',{});
    if(!options)return false;
    const credential=await navigator.credentials.get({
      publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)
    });
    const result=await call('login/finish',credential.toJSON());
    if(result?.ok)$('syncPassword').value='';
    return result?.ok;
  },true);

  return (signedIn,busy)=>{
    login.hidden=!enabled||!supported||signedIn||!navigator.onLine;
    manager.hidden=!signedIn||!navigator.onLine;
    if(manager.hidden){manager.open=false;password.value='';name.value='';}
    login.disabled=busy;
    for(const button of manager.querySelectorAll('button'))button.disabled=busy;
  };
};
