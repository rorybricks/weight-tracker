'use strict';
// Export pure helpers for tests; runtime uses the existing local tracker state.
const TrackerMerge = (() => {
  const G=typeof GoalAnalytics!=='undefined'?GoalAnalytics:require('./goals.js');
  const initial = () => ({version:1,notesVersion:1,height:180,goals:{weight:null,fat:null,waist:null,targetDate:null},goalPlanId:null,goalHistory:[],entries:[]});
  const canonical = s => ({version:1,notesVersion:1,height:s.height,goals:{weight:s.goals?.weight??null,fat:s.goals?.fat??null,waist:s.goals?.waist??null,targetDate:s.goals?.targetDate??null},...G.canonical(s),entries:s.entries.map(e=>({date:e.date,weight:e.weight,fat:e.fat??null,waist:e.waist??null,...(e.note?{note:e.note}:{})})).sort((a,b)=>a.date.localeCompare(b.date))});
  const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  const same = (a,b) => equal(canonical(a),canonical(b));
  function merge(base, local, remote, choice=null) {
    base=canonical(base); local=canonical(local); remote=canonical(remote);
    const conflicts=[];
    function value(label,b,l,r) {
      if(equal(l,r))return l;
      if(equal(l,b))return r;
      if(equal(r,b))return l;
      conflicts.push({label,local:l,remote:r});
      return choice==='remote'?r:l;
    }
    const result=initial();
    result.height=value('Height',base.height,local.height,remote.height);
    if([base,local,remote].some(s=>s.goalPlanId!==null)){
      const active=s=>({id:s.goalPlanId,goals:s.goals});
      const selected=value('Active goal plan',active(base),active(local),active(remote));
      result.goals=selected.goals;result.goalPlanId=selected.id;
    }else{
      for(const k of Object.keys(result.goals))result.goals[k]=value(k+' goal',base.goals[k],local.goals[k],remote.goals[k]);
    }
    // Merge history by ID, including explicit deletion when importing a backup.
    const histories=[base,local,remote].map(s=>new Map(s.goalHistory.map(p=>[p.id,p])));
    for(const id of [...new Set(histories.flatMap(m=>[...m.keys()]))].sort()){
      const record=value('Goal history '+id,...histories.map(m=>m.get(id)??null));
      if(record)result.goalHistory.push(record);
    }
    // Never leave an active reference dangling after a concurrent import.
    if(result.goalPlanId&&!result.goalHistory.some(p=>p.id===result.goalPlanId&&G.sameTargets(p.goals,result.goals))){
      const record=[local,remote,base].flatMap(s=>s.goalHistory).find(p=>p.id===result.goalPlanId&&G.sameTargets(p.goals,result.goals));
      if(record){result.goalHistory=result.goalHistory.filter(p=>p.id!==record.id);result.goalHistory.push(record);}
    }
    result.goalHistory.sort((a,b)=>a.id.localeCompare(b.id));
    const maps=[base,local,remote].map(s=>new Map(s.entries.map(e=>[e.date,e])));
    const dates=[...new Set(maps.flatMap(m=>[...m.keys()]))].sort();
    for(const d of dates){
      const [b,l,r]=maps.map(m=>m.get(d)??null);
      // A date is atomic: edit vs delete and competing values require a choice.
      const e=value(d,b,l,r);
      if(e!==null)result.entries.push(e);
    }
    return {state:result,conflicts};
  }
  return {initial,canonical,equal,same,merge};
})();
if(typeof module!=='undefined')module.exports=TrackerMerge;
if(typeof window!=='undefined'&&typeof document!=='undefined')(() => {
  if(typeof exampleMode!=='undefined' && exampleMode)return;
  const M=TrackerMerge;
  const t=typeof translations !== "undefined" ? key=>translations[language]?.[key] ?? key : key=>key;
  let signedIn=false,busy=false,timer=null,conflict=null,choice=null,resetRequired=false;
  let applying=false, paused=false, authRequired=false;
  const status=text=>{$('syncStatus').textContent=text;};
  const validMeta=m=>m&&typeof m.instance==='string'&&Number.isSafeInteger(m.revision)&&m.revision>=0&&validState(m.base)&&(!m.pending||(validState(m.pending.local)&&validState(m.pending.request?.state)&&m.pending.request.instance===m.instance&&Number.isSafeInteger(m.pending.request.revision)&&/^[a-f0-9]{32}$/.test(m.pending.request.request_id)));
  if(!validMeta(syncMeta))syncMeta=null;
  const dirty=()=>!syncMeta||!!syncMeta.pending||!M.same(syncMeta.base,state);
  const stamp=()=>syncMeta?.lastSync?new Date(syncMeta.lastSync).toLocaleString(t("en-GB")):'';
  const passkeys=window.setupPasskeys?.(api,async (action,login)=>{
    if(busy)return;
    busy=true;ui();
    let success=false;
    try{
      success=await action();
      if(success&&login){signedIn=true;authRequired=false;paused=false;}
    }finally{busy=false;ui();}
    if(success&&login)sync();
  });
  function ui(){
    passkeys?.(signedIn,busy);
    $('syncLogout').hidden=!signedIn;
    $('syncLogin').hidden=signedIn||!navigator.onLine;
    $('syncNow').disabled=busy;
    $('syncLogout').disabled=busy;
    $('syncConflict').hidden=!conflict;
    $('syncReset').hidden=!resetRequired;
    if($('syncUseServer'))$('syncUseServer').disabled=busy;
    $('syncReconnect').disabled=busy;
  }
  const offline=()=>status((dirty()?t("Offline · local changes waiting to sync"):t("Offline · last synced ")+stamp())+'.');
  function schedule(delay=400){
    clearTimeout(timer);
    timer=setTimeout(()=>{if(!paused)sync();},delay);
  }
  function apply(next,meta,preserveDrafts=true){
    applying=true;
    try{
      // Do not wipe unsaved profile form fields during a background refresh.
      const currentInputs=[['height',state.height],['goalDate',state.goals.targetDate??''],...Object.entries(goalFields).map(([k,f])=>[f.id,state.goals[k]??''])];
      const drafts=preserveDrafts?currentInputs.filter(([id,v])=>String($(id).value)!==String(typeof profileInputValue==='function'?profileInputValue(id,v):v)).map(([id])=>[id,$(id).value]):[];
      const anchors=typeof draftAnchors!=='undefined'?Object.fromEntries(drafts.filter(([id])=>draftAnchors[id]).map(([id])=>[id,draftAnchors[id]])):{};
      persist(next,meta);
      for(const [id,v] of drafts){$(id).value=v;if(anchors[id])draftAnchors[id]=anchors[id];}
    }finally{applying=false;}
  }
  window.weightSyncChanged=()=>{
    if(applying)return;
    conflict=null;choice=null;
    if(!navigator.onLine)offline();
    else if(signedIn){status(t("Saved locally · waiting to synchronize"));schedule();}
    else status(t("Saved locally · sign in to synchronize"));
    ui();
  };
  async function api(path,method='GET',body){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch('./api/'+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,
        headers:{'X-Tracker-Request':'1',...(body===undefined?{}:{'Content-Type':'application/json'})},
        ...(body===undefined?{}:{body:JSON.stringify(body)})});
      const json=await response.json();
      return {code:response.status,json};
    }finally{clearTimeout(timeout);}
  }
  function validRemote(r){return r&&typeof r.instance==='string'&&Number.isSafeInteger(r.revision)&&r.revision>=0&&validState(r.state);}
  function showConflict(items,remote,local){
    const value=(v,m)=>typeof formatSyncMetric==='function'?formatSyncMetric(v,m):v==null?'—':v+({weight:' kg',waist:' cm',fat:'%'}[m]||'');
    const desc=v=>v?.goals?[t('weight goal')+': '+value(v.goals.weight,'weight'),t('fat goal')+': '+value(v.goals.fat,'fat'),t('waist goal')+': '+value(v.goals.waist,'waist'),t('targetDate goal')+': '+(v.goals.targetDate??'—')].join(' · '):v===null?t("Not set / deleted"):typeof v==='object'?value(v.weight,'weight')+(v.fat===null?'':', '+value(v.fat,'fat')+' '+t('Body fat'))+(v.waist===null?'':', '+value(v.waist,'waist')+' '+t('Waist'))+(v.note?"; "+t("Measurement note")+": "+v.note:""):String(v);
    conflict={remote,local,items};choice=null;
    $('syncConflictList').replaceChildren();
    for(const item of items){
      const li=document.createElement('li');
      li.textContent=(item.label.startsWith('Goal history ')?t('Goal history')+item.label.slice(12):t(item.label))+t(": This device — ")+desc(item.local)+t('; Server — ')+desc(item.remote);
      $('syncConflictList').append(li);
    }
    status(t("Synchronization paused · review conflicting changes."));
  }
  function accept(remote, sentLocal){
    if(syncMeta&&syncMeta.instance===remote.instance&&syncMeta.revision>remote.revision){schedule();return;}
    // If a user saved while the request was in flight, replay that later edit
    // over the acknowledged snapshot, rather than replacing their newer state.
    const next=M.merge(sentLocal,state,remote.state,'local').state;
    apply(next,{instance:remote.instance,revision:remote.revision,base:M.canonical(remote.state),lastSync:new Date().toISOString()});
    conflict=null;choice=null;resetRequired=false;
    status(dirty()?t("Saved locally · more changes waiting to sync"):t("Synced · ")+stamp());
    if(dirty())schedule();
  }
  function maintenanceStatus(){signedIn=true;authRequired=false;status(t('Server maintenance · changes saved locally; synchronization will resume when available.'));}
  async function sendPending(){
    const pending=syncMeta.pending;
    const write=await api('sync','PUT',pending.request);
    if(write.code===503&&write.json?.maintenance===true){maintenanceStatus();return;}
    if(write.code===426){apply(state,{...syncMeta,pending:null});schedule(300);return;}
    if(write.code===409){
      apply(state,{...syncMeta,pending:null});
      if(validRemote(write.json)&&syncMeta&&(syncMeta.instance!==write.json.instance||syncMeta.revision>write.json.revision)){
        resetRequired=true;conflict=null;choice=null;status(t("Synchronization paused · database changed"));return;
      }
      status(t("Server changed during sync · retrying"));schedule(300);return;
    }
    if(write.code===401){signedIn=false;authRequired=true;status(t("Session expired · sign in again"));return;}
    if(write.code!==200||!validRemote(write.json))throw Error(write.json?.error||'Invalid server response');
    signedIn=true;authRequired=false;
    accept(write.json,pending.local);
    // An earlier write may have succeeded before its response was lost. Pull
    // again to get any server revisions made after that acknowledgement.
    schedule(300);
  }
  async function sync(){
    if(busy||paused)return;
    if(!navigator.onLine){offline();ui();return;}
    busy=true;ui();
    try{
      status(t("Synchronizing…"));
      if(syncMeta?.pending){await sendPending();return;}
      const response=await api('sync');
      if(response.code===401){signedIn=false;authRequired=true;conflict=null;choice=null;status(t("Local data available · sign in to synchronize"));return;}
      if(response.code!==200||!validRemote(response.json))throw Error('Server response invalid');
      signedIn=true;authRequired=false;
      if(response.json.maintenance===true){maintenanceStatus();return;}
      const remote=response.json;
      if(syncMeta&&(syncMeta.instance!==remote.instance||syncMeta.revision>remote.revision)){
        resetRequired=true;conflict=null;choice=null;status(t("Synchronization paused · database changed"));return;
      }
      resetRequired=false;
      const local=M.canonical(state),base=syncMeta?.base??M.initial();
      const resolved=choice&&choice.instance===remote.instance&&choice.revision===remote.revision&&M.same(choice.local,local)&&M.same(choice.remote,remote.state)?choice.side:null;
      const merged=M.merge(base,local,remote.state,resolved);
      if(merged.conflicts.length&&!resolved){showConflict(merged.conflicts,remote,local);return;}
      if(M.same(merged.state,remote.state)){accept(remote,local);return;}
      const request_id=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
      const request={request_id,instance:remote.instance,revision:remote.revision,state:merged.state};
      // Journal the exact mutation before sending. Retrying it is idempotent.
      apply(state,{instance:remote.instance,revision:syncMeta?.revision??0,base,lastSync:syncMeta?.lastSync??null,pending:{local,request}});
      await sendPending();
    }catch(error){status(t("Server unavailable or sync failed · data kept locally. Tap Sync now to retry."));console.warn('Synchronization failed:',error.message);}
    finally{busy=false;ui();}
  }
  function select(side){
    if(!conflict||busy)return;
    choice={side,local:conflict.local,remote:conflict.remote.state,instance:conflict.remote.instance,revision:conflict.remote.revision};
    sync();
  }
  $('syncKeepLocal').onclick=()=>select('local');
  $('syncKeepRemote').onclick=()=>select('remote');
  $('syncNow').onclick=()=>{paused=false;sync();};
  if($('syncUseServer'))$('syncUseServer').onclick=async()=>{
    if(busy||!resetRequired||!navigator.onLine)return;
    if(!confirm(t("Replace all measurements, goals and height on this device with the current server data? Local changes and unsaved form edits will be discarded, not uploaded. Export your local backup first.")))return;
    const before=M.canonical(state),metaBefore=JSON.stringify(syncMeta);
    busy=true;ui();status(t("Fetching restored server data…"));
    try{
      const response=await api('sync');
      if(response.code===401){signedIn=false;authRequired=true;status(t("Sign in before accepting restored data"));return;}
      if(response.code!==200||!validRemote(response.json))throw Error('Invalid server response');
      if(response.json.maintenance===true){maintenanceStatus();return;}
      if(!M.same(state,before)||JSON.stringify(syncMeta)!==metaBefore){
        status(t("Local data changed during recovery · review and try again"));return;
      }
      const remote=response.json,base=M.canonical(remote.state);
      apply(base,{instance:remote.instance,revision:remote.revision,base,lastSync:new Date().toISOString()},false);
      if(typeof resetForm==='function')resetForm();
      signedIn=true;authRequired=false;paused=false;resetRequired=false;conflict=null;choice=null;
      status(t("Restored server data accepted · ")+stamp());
    }catch(error){status(t("Could not fetch restored data · local measurements preserved"));}
    finally{busy=false;ui();}
  };
  $('syncReconnect').onclick=()=>{
    if(busy||!confirm(t("Reconnect as a new device? The current local measurements will be merged with the server. Export a backup first.")))return;
    apply(state,null);resetRequired=false;conflict=null;choice=null;sync();
  };
  $('syncLogin').addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    busy=true;ui();status(t("Signing in…"));
    const password=$('syncPassword').value;$('syncPassword').value='';
    try{
      const result=await api('login','POST',{password});
      if(result.code!==200){status(t(result.json?.error||"Sign-in failed"));return;}
      signedIn=true;authRequired=false;paused=false;
    }catch(e){status(t("Sign-in unavailable · local data remains available"));}
    finally{busy=false;ui();}
    if(signedIn)sync();
  });
  $('syncLogout').onclick=async()=>{
    if(busy)return;
    busy=true;ui();
    try{
      const result=await api('logout','POST',{});
      if(![200,401].includes(result.code))throw Error();
      paused=true;signedIn=false;authRequired=true;conflict=null;choice=null;clearTimeout(timer);status(t("Signed out · measurements remain on this device"));
    }catch(e){status(t("Could not sign out on server. Reconnect and try again."));}
    finally{busy=false;ui();}
  };
  // Other tabs on the same origin can refresh their local view. A single active
  // editing tab per device is recommended; the server coordinates different devices.
  window.addEventListener('storage',e=>{
    if(e.key!==KEY||!e.newValue)return;
    try{
      const fresh=JSON.parse(e.newValue);
      if(!validState(fresh))return;
      const changed=!M.same(state,fresh);
      syncMeta=validMeta(fresh.sync)?fresh.sync:null;
      if(changed){state=normalizeState(fresh);conflict=null;choice=null;render();}
      if(signedIn&&!paused&&dirty())schedule();
    }catch(e){}
  });
  window.addEventListener('online',()=>{if(!paused)sync();});
  window.addEventListener('offline',()=>{offline();ui();});
  window.addEventListener('focus',()=>{if(!paused&&!conflict&&!resetRequired)sync();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!paused&&!conflict&&!resetRequired)sync();});
  setInterval(()=>{if(document.visibilityState==='visible'&&!authRequired&&!paused&&!conflict&&!resetRequired)sync();},30000);
  ui();sync();
})();
