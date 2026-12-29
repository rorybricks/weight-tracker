'use strict';
// On-demand authenticated diagnostics. Never cache or store server status.
(() => {
  if(exampleMode)return;
  const button=document.getElementById('diagnosticsRefresh');
  const result=document.getElementById('diagnosticsResult');
  button.addEventListener('click',async()=>{
    result.replaceChildren();
    if(!navigator.onLine){result.textContent=t('Offline · server diagnostics unavailable.');return;}
    button.disabled=true;result.textContent=t('Checking server status…');
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
    try{
      const response=await fetch('./api/status',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(response.status===401){result.textContent=t('Sign in to view server diagnostics.');return;}
      if(![200,503].includes(response.status))throw Error();
      const status=await response.json();
      const labels={available:'Snapshot found',not_created:'No snapshot found',disabled:'Disabled',unavailable:'Unavailable'};
      if(typeof status.version!=='string'||!['ready','unavailable'].includes(status.database)||typeof status.maintenance!=='boolean'||!Object.hasOwn(labels,status.backup?.state))throw Error();
      const date=status.backup.last_daily_date;
      const fields=[
        ['Server version',status.version],
        ['Build date',status.built || '—'],
        ['Commit',status.commit?.slice(0,12) || '—'],
        ['Last synchronization',syncMeta?.lastSync ? new Date(syncMeta.lastSync).toLocaleString(t('en-GB')) : '—'],
        ['Database readiness',t(status.database==='ready'?'Ready':'Unavailable')],
        ['Maintenance mode',t(status.maintenance?'Enabled':'Disabled')],
        ['Daily backup',t(labels[status.backup.state])],
        ['Latest daily backup date',typeof date==='string'&&validCalendarDate(date)?fmtDate(date):'—']
      ];
      const list=document.createElement('dl');
      for(const [label,value] of fields){
        const dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent=t(label);dd.textContent=value;list.append(dt,dd);
      }
      result.replaceChildren(list);
    }catch(error){result.textContent=t(navigator.onLine?'Could not retrieve server diagnostics.':'Offline · server diagnostics unavailable.');}
    finally{clearTimeout(timeout);button.disabled=false;}
  });
})();
