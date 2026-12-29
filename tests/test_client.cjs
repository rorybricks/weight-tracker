const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const {webcrypto}=require('node:crypto');
const M=require('../static/sync.js');
const script=fs.readFileSync(path.join(__dirname,'../static/sync.js'),'utf8');
const clone=v=>JSON.parse(JSON.stringify(v));
let server={instance:'test-instance',revision:0,state:M.initial()};
const receipts=new Map();let loseResponse=false,maintenance=false,pauseNextWrite=false;
function device(saved=null,online=true){
  const events={},els=new Map(),storage={value:saved};
  const get=id=>{if(!els.has(id))els.set(id,{value:'',textContent:'',hidden:false,disabled:false,children:[],
    addEventListener(n,f){this[n]=f},replaceChildren(){this.children=[]},append(el){this.children.push(el)}});return els.get(id);};
  const document={visibilityState:'visible',createElement:()=>({}),addEventListener(n,f){events[n]=f}};
  const window={addEventListener(n,f){events[n]=f}};
  const initial=saved?clone(saved.state):M.initial();let signedIn=true;
  const ctx=vm.createContext({window,document,$:get,navigator:{onLine:online},crypto:webcrypto,Uint8Array,AbortController,
    setTimeout:()=>1,clearTimeout(){},setInterval(){},console:{warn(){}},confirm:()=>true,
    state:initial,syncMeta:saved?clone(saved.meta):null,KEY:'tracker',
    validState:s=>s&&s.version===1&&Array.isArray(s.entries),normalizeState:M.canonical,
    goalFields:{weight:{id:'goalWeight'},fat:{id:'goalFat'},waist:{id:'goalWaist'}},render(){},
    persist(next,meta){ctx.state=clone(next);ctx.syncMeta=clone(meta);storage.value={state:clone(next),meta:clone(meta)};window.weightSyncChanged?.();},
    fetch:async(url,opts)=>{
      if(!ctx.navigator.onLine)throw Error('offline');
      const body=opts.body?JSON.parse(opts.body):null;
      let status=200,json;
      if(url.endsWith('/login')){signedIn=true;json={ok:true};}
      else if(url.endsWith('/logout')){signedIn=false;json={ok:true};}
      else if(!signedIn){status=401;json={error:'sign in'};}
      else if(opts.method==='PUT'&&(maintenance||pauseNextWrite)){maintenance=true;pauseNextWrite=false;status=503;json={maintenance:true};}
      else if(opts.method==='PUT'){
        if(receipts.has(body.request_id))json=receipts.get(body.request_id);
        else if(body.instance!==server.instance||body.revision!==server.revision){status=409;json=server;}
        else{server={instance:server.instance,revision:server.revision+1,state:clone(body.state)};json=clone(server);receipts.set(body.request_id,json);
          if(loseResponse){loseResponse=false;throw Error('response lost');}}
      }else json=maintenance?{...server,maintenance:true}:server;
      return {status,json:async()=>clone(json)};
    }});
  ctx.GoalAnalytics=require('../static/goals.js');
  vm.runInContext(script,ctx);
  return {ctx,events,get,storage,save(entries){ctx.persist({...ctx.state,entries},ctx.syncMeta);},sync(){get('syncNow').onclick();},offline(){ctx.navigator.onLine=false;events.offline();},online(){ctx.navigator.onLine=true;events.online();}};
}
async function settle(){for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));}
const e=(date,weight)=>({date,weight,fat:null,waist:null});
(async()=>{
  const a=device(),b=device();await settle();
  assert.equal(a.ctx.syncMeta.revision,0);assert.equal(b.ctx.syncMeta.revision,0);
  a.offline();a.save([e('2026-12-26',81)]);assert.match(a.get('syncStatus').textContent,/Offline/);
  const aReload=device(a.storage.value,false);aReload.offline();await settle();assert.equal(aReload.ctx.state.entries.length,1);
  b.save([e('2026-12-27',80)]);b.sync();await settle();
  aReload.online();await settle();
  assert.deepEqual(server.state.entries,[e('2026-12-26',81),e('2026-12-27',80)]);
  b.sync();await settle();assert.equal(b.ctx.state.entries.length,2);
  // Competing edits of one date require explicit resolution.
  aReload.offline();aReload.save([e('2026-12-26',82),e('2026-12-27',80)]);
  b.save([e('2026-12-26',83),e('2026-12-27',80)]);b.sync();await settle();
  aReload.online();await settle();assert.equal(aReload.get('syncConflict').hidden,false);
  assert.match(aReload.get('syncConflictList').children[0].textContent,/82 kg.*83 kg/);
  aReload.get('syncKeepLocal').onclick();await settle();assert.equal(server.state.entries[0].weight,82);
  // The server accepted a write but the response was lost. A subsequent local
  // deletion must not be mistaken for an unchanged record after retry.
  aReload.save([...aReload.ctx.state.entries,e('2026-12-28',79)]);
  loseResponse=true;aReload.sync();await settle();
  assert(aReload.ctx.syncMeta.pending);assert.equal(server.state.entries.length,3);
  aReload.save(aReload.ctx.state.entries.filter(x=>x.date!=='2026-12-28'));
  const restarted=device(aReload.storage.value);await settle();
  assert.equal(restarted.ctx.syncMeta.pending,undefined);
  assert.equal(restarted.ctx.state.entries.length,2);
  restarted.sync();await settle();assert.equal(server.state.entries.length,2);
  // An offline goal change survives reload and merges with another device's measurement.
  restarted.offline();
  const G=require('../static/goals.js');
  const goalState=G.save(restarted.ctx.state,{weight:76,targetDate:'2027-03-31'},'2026-12-28',()=> 'a'.repeat(32));
  restarted.ctx.persist(goalState,restarted.ctx.syncMeta);
  const goalReload=device(restarted.storage.value,false);
  b.sync();await settle();
  b.save([...b.ctx.state.entries,e('2026-12-29',79)]);b.sync();await settle();
  goalReload.online();await settle();
  assert.equal(server.state.goalHistory.length,1);assert.equal(server.state.goalPlanId,'a'.repeat(32));
  assert.equal(server.state.entries.length,3);
  assert.equal(server.state.goalHistory[0].baseline.weight,80);
  b.sync();await settle();
  assert.equal(b.ctx.state.goalHistory.length,1);
  restarted.online();restarted.sync();await settle();
  assert.equal(restarted.ctx.state.goalHistory.length,1);
  // Maintenance detected on GET and also racing an already-journaled PUT.
  const before=server.revision;
  maintenance=true;restarted.save([...restarted.ctx.state.entries,e('2026-12-30',78)]);
  restarted.sync();await settle();assert.match(restarted.get('syncStatus').textContent,/Server maintenance/);
  assert.equal(server.revision,before);assert.equal(restarted.ctx.state.entries.length,4);
  maintenance=false;pauseNextWrite=true;restarted.sync();await settle();
  assert(restarted.ctx.syncMeta.pending);assert.equal(server.revision,before);
  const maintReload=device(restarted.storage.value);await settle();
  assert(maintReload.ctx.syncMeta.pending);assert.match(maintReload.get('syncStatus').textContent,/Server maintenance/);
  maintenance=false;maintReload.sync();await settle();
  assert.equal(maintReload.ctx.syncMeta.pending,undefined);assert.equal(server.state.entries.length,4);
  restarted.sync();await settle();
  // A restore changes the database identity and must not silently upload old history.
  server={instance:'restored-instance',revision:0,state:{...M.initial(),entries:[e('2026-12-26',81)]}};
  receipts.clear();
  restarted.online();restarted.sync();await settle();
  assert.equal(restarted.get('syncReset').hidden,false);
  assert.equal(restarted.ctx.state.entries.length,4);
  assert.equal(server.state.entries.length,1);
  await restarted.get('syncUseServer').onclick();await settle();
  assert.equal(restarted.get('syncReset').hidden,true);
  assert.equal(restarted.ctx.state.entries.length,1);
  assert.equal(restarted.ctx.syncMeta.instance,'restored-instance');
  restarted.sync();await settle();assert.equal(server.revision,0);
  await restarted.get('syncLogout').onclick();await settle();
  assert.equal(restarted.ctx.state.entries.length,1);assert.equal(restarted.get('syncLogin').hidden,false);
  console.log('PASS: offline save/reload, reconnect, two-device sync, conflict UI, lost response recovery, deletion, sign-out.');
})().catch(err=>{console.error(err);process.exit(1);});
