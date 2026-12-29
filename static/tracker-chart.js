'use strict';
let chartData=[],activePoint=-1,chartTop=0,chartBottom=0;
function hideTooltip(){activePoint=-1;for(const id of ['chartTooltip','chartCrosshair','chartPoint'])$(id).hidden=true;}
function nearestPoint(points,x){if(!points.length)return -1;let lo=0,hi=points.length-1;while(lo<hi){const mid=Math.floor((lo+hi)/2);if(points[mid].x<x)lo=mid+1;else hi=mid;}return lo>0&&Math.abs(points[lo-1].x-x)<=Math.abs(points[lo].x-x)?lo-1:lo;}
function showTooltip(index){
 if(index<0||index>=chartData.length){hideTooltip();return;}
 activePoint=index;const p=chartData[index],box=$('chartTooltip'),marker=$('chartPoint'),line=$('chartCrosshair');
 $('tipDate').textContent=p.label;$('tipValue').textContent=p.metricLabel+': '+displayMetric(p.value,p.metric)+(p.metric==='fat'?'%':config[p.metric].unit);
 $('tipCount').textContent=p.count==null?'':p.count+' '+(p.count===1?t("reading"):t("readings"))+t(" in period");
 box.hidden=false;marker.hidden=false;line.hidden=false;marker.style.left=p.x+'px';marker.style.top=p.y+'px';marker.style.background=p.color;line.style.left=p.x+'px';line.style.top=chartTop+'px';line.style.height=(chartBottom-chartTop)+'px';
 const bounds=$('chart').getBoundingClientRect(),bw=box.offsetWidth,bh=box.offsetHeight;box.style.left=Math.max(4,Math.min(bounds.width-bw-4,p.x-bw/2))+'px';box.style.top=Math.max(0,Math.min(bounds.height-bh-4,p.y-bh-12<0?p.y+10:p.y-bh-12))+'px';
}
function tooltipAt(event){const r=$('chart').getBoundingClientRect();showTooltip(nearestPoint(chartData,event.clientX-r.left));}
$('chart').addEventListener('pointermove',ev=>{if(ev.pointerType==='mouse'||ev.pointerType==='pen')tooltipAt(ev);});
$('chart').addEventListener('pointerdown',tooltipAt);
$('chart').addEventListener('pointerleave',ev=>{if(ev.pointerType==='mouse')hideTooltip();});
$('chart').addEventListener('blur',hideTooltip);
$('chart').addEventListener('keydown',ev=>{if(ev.key==='Escape'){hideTooltip();return;}if(!chartData.length)return;if(['ArrowLeft','ArrowRight','Home','End'].includes(ev.key)){ev.preventDefault();const i=ev.key==='Home'?0:ev.key==='End'?chartData.length-1:activePoint<0?0:Math.min(chartData.length-1,Math.max(0,activePoint+(ev.key==='ArrowRight'?1:-1)));showTooltip(i);}});
let themePreference='system',darkTheme=false;
const themeMedia=typeof window.matchMedia==='function'?window.matchMedia('(prefers-color-scheme: dark)'):null;
try{const saved=profileStorage().getItem('weightBodyTracker.theme');if(['system','light','dark'].includes(saved))themePreference=saved;}catch(e){}
function applyTheme(preference,save=false){themePreference=preference;darkTheme=preference==='dark'||(preference==='system'&&!!themeMedia?.matches);if(document.documentElement)document.documentElement.dataset.theme=darkTheme?'dark':'light';const meta=document.querySelector?.('meta[name="theme-color"]');if(meta)meta.setAttribute('content',darkTheme?'#122320':'#106b59');$('themeSelect').value=preference;if(save){try{profileStorage().setItem('weightBodyTracker.theme',preference);}catch(e){}}draw();if(typeof renderAdvanced==='function')renderAdvanced();}
$('themeSelect').addEventListener('change',()=>applyTheme($('themeSelect').value,true));
if(themeMedia){const update=()=>{if(themePreference==='system')applyTheme('system');};if(themeMedia.addEventListener)themeMedia.addEventListener('change',update);else if(themeMedia.addListener)themeMedia.addListener(update);}
function drawIndicatorBands(ctx,zones,low,high,left,right,yp){
 const legend=$('indicatorLegend');
 legend.replaceChildren();
 ctx.save();
 for(const zone of zones){
   const from=Math.max(low,zone.from),to=Math.min(high,zone.to);
   if(from>=to)continue;
   ctx.fillStyle=zone.color+(darkTheme?'40':'25');
   ctx.fillRect(left,yp(to),right-left,yp(from)-yp(to));
   const item=goalText(legend,'span',indicatorBandText(zone,metric),'indicator-band');
   item.style.borderColor=zone.color;
 }
 ctx.restore();
 legend.hidden=!legend.childElementCount;
}
function draw(){
 if(typeof Indicators!=='undefined')$('indicatorLegend').hidden=true;
 hideTooltip();chartData=[];const canvas=$('chart'),rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;if(w<1||h<1)return;const dpr=window.devicePixelRatio||1;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);const base=config[metric],darkColors={weight:'#69cdb1',bmi:'#8ec4ef',fat:'#c3a5e8',waist:'#e8b17a',fatMass:'#ee9bb1',leanMass:'#83d5cf',ratio:'#9cc9f1'},c={...base,color:darkTheme?darkColors[metric]:base.color};$('chartLabel').textContent=c.label;$('legendDot').style.background=c.color;
 const aggregation=$('aggregation').value,weekly=aggregation==='weekly',rolling=['rolling','rolling14','rolling30','rolling90'].includes(aggregation),rollingDays=aggregation==='rolling'?7:Number(aggregation.slice(7)),monthly=aggregation==='monthly',period=weekly||monthly;const valueOf=e=>period||rolling?e[metric]:getValue(e,metric);const range=$('range').value,custom=range==='custom',from=$('chartFrom').value,to=$('chartTo').value,validCustom=validDate(from)&&validDate(to)&&from<=to;
 $('customRangeFields').hidden=!custom;$('customRangeMessage').textContent=custom&&!validCustom?t('Select valid start and end dates.'):'';
 const rows=custom&&validCustom?ordered().filter(e=>e.date>=from&&e.date<=to):ordered();
 let data=(weekly?weeklyAverages(rows):monthly?monthlyAverages(rows):rolling?rollingAverages(ordered(),rollingDays):rows).filter(e=>valueOf(e)!==null);
 if(custom){if(!validCustom)data=[];else if(rolling)data=data.filter(e=>e.date>=from&&e.date<=to);}
 else if(range!=='all'){const cutoff=addDays(localDate(),-Number(range)+1);data=data.filter(e=>(period?e.end:e.date)>=cutoff);}if(period||rolling)$('chartLabel').textContent=c.label+(weekly?t(" · weekly avg"):monthly?t(" · monthly avg"):rollingDays===7?t(" · 7-day avg"):t(" · Rolling average: ")+rollingDays+" "+t("days"));const goal=preferences.chart.goal?(state.goals[metric]??null):null;$('goalLegend').hidden=goal===null||!data.length;$('goalLegendText').textContent=goal===null?'':t("Personal goal: ")+displayMetric(goal,metric)+unitFor(metric);
 const empty=$('emptyChart');empty.hidden=data.length>0;
 if(!data.length){empty.querySelector('strong').textContent=state.entries.length?t("No data in this view"):t("No measurements yet");empty.querySelector('span').textContent=state.entries.length?t("Choose another date range or add a measurement."):t("Add an entry to start tracking.");$('chartCaption').textContent=t("No data to display.");canvas.setAttribute('aria-label',c.label+t(": no data"));return;}
 const vals=data.map(valueOf),bounds=goal===null?vals:[...vals,goal],vmin=Math.min(...bounds),vmax=Math.max(...bounds);let padding=Math.max((vmax-vmin)*.18,metric==='ratio'?0.015:metric==='weight'?0.5:0.3);let low=Math.max(0,vmin-padding),high=vmax+padding;const left=49,right=w-15,top=15,bottom=h-37;const timestamp=e=>Date.parse(e.date+'T00:00:00Z'),start=timestamp(data[0]),end=timestamp(data.at(-1));const xp=e=>start===end?(left+right)/2:left+(timestamp(e)-start)/(end-start)*(right-left);const yp=v=>bottom-(v-low)/(high-low)*(bottom-top);
 if(typeof Indicators!=='undefined' && preferences.indicators.enabled)
   drawIndicatorBands(ctx,Indicators.bands(metric,preferences.indicators),low,high,left,right,yp);
 ctx.font='11px system-ui';ctx.textBaseline='middle';ctx.fillStyle=darkTheme?'#a9bfba':'#607574';ctx.strokeStyle=darkTheme?'#364c47':'#e1ebe7';ctx.lineWidth=1;for(let i=0;i<=4;i++){const y=top+(bottom-top)*i/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();ctx.textAlign='right';ctx.fillText(displayMetric(high-(high-low)*i/4,metric),left-9,y);}
 const points=data.map((e,i)=>[xp(e),yp(vals[i])]);chartTop=top;chartBottom=bottom;
 chartData=data.map((e,i)=>({x:points[i][0],y:points[i][1],value:vals[i],metric,metricLabel:c.label,color:c.color,label:weekly?fmtDate(e.date)+' – '+fmtDate(e.end):monthly?fmtMonth(e.date):rolling?fmtDate(addDays(e.date,1-rollingDays))+' – '+fmtDate(e.date):fmtDate(e.date),count:period||rolling?(['fat','fatMass','leanMass'].includes(metric)?e.fatCount:['waist','ratio'].includes(metric)?e.waistCount:e.count):null}));
 if(goal!==null){ctx.save();ctx.setLineDash([6,5]);ctx.strokeStyle=darkTheme?'#a9bfba':'#7b8583';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(left,yp(goal));ctx.lineTo(right,yp(goal));ctx.stroke();ctx.restore();}
 if(points.length>1){const gradient=ctx.createLinearGradient(0,top,0,bottom);gradient.addColorStop(0,c.color+'25');gradient.addColorStop(1,c.color+'00');ctx.beginPath();ctx.moveTo(points[0][0],bottom);for(const p of points)ctx.lineTo(...p);ctx.lineTo(points.at(-1)[0],bottom);ctx.closePath();ctx.fillStyle=gradient;ctx.fill();ctx.beginPath();ctx.moveTo(...points[0]);points.slice(1).forEach(p=>ctx.lineTo(...p));ctx.strokeStyle=c.color;ctx.lineWidth=2.5;ctx.lineJoin='round';ctx.stroke();}
 ctx.fillStyle=c.color;if(points.length===1||(preferences.chart.markers&&points.length<=40)){for(const p of points){ctx.beginPath();ctx.arc(...p,3.8,0,Math.PI*2);ctx.fill();ctx.strokeStyle=darkTheme?'#1d302d':'white';ctx.lineWidth=1.5;ctx.stroke();}}
 ctx.fillStyle=darkTheme?'#a9bfba':'#607574';ctx.textAlign='center';ctx.textBaseline='top';if(start===end){ctx.fillText(monthly?fmtMonth(data[0].date,true):fmtShort(data[0].date),(left+right)/2,bottom+12);}else if(monthly){const n=Math.min(data.length,Math.max(2,Math.min(5,Math.floor((right-left)/90))));for(let i=0;i<n;i++){const e=data[Math.round((data.length-1)*i/(n-1))];ctx.textAlign=i===0?'left':i===n-1?'right':'center';ctx.fillText(fmtMonth(e.date,true),xp(e),bottom+12);}}else{const n=Math.max(2,Math.min(5,Math.floor((right-left)/75)));for(let i=0;i<n;i++){const ts=start+(end-start)*i/(n-1);const label=fmtShort(new Date(ts).toISOString().slice(0,10));ctx.textAlign=i===0?'left':i===n-1?'right':'center';ctx.fillText(label,left+(right-left)*i/(n-1),bottom+12);}}
 $('chartCaption').textContent=data.length+' '+(weekly?(data.length===1?t("week"):t("weeks")):monthly?(data.length===1?t("month"):t("months")):(data.length===1?t("measurement"):t("measurements")))+' · '+fmtDate(data[0].date)+(period?' – '+fmtDate(data.at(-1).end):data.length>1?' – '+fmtDate(data.at(-1).date):'')+(period&&custom?t(" · Selected dates only; partial calendar periods possible"):weekly?t(" · Full calendar weeks, available readings only"):monthly?t(" · Calendar months, available readings only"):rolling?rollingDays===7?t(" · Each logged date and the previous 6 calendar days; missing readings excluded"):t(" · Rolling window: ")+rollingDays+t(" days; missing readings excluded"):'');canvas.setAttribute('aria-label',c.label+t(" trend from ")+displayMetric(vals[0],metric)+t(" to ")+displayMetric(vals.at(-1),metric)+'; '+data.length+(weekly?t(" weekly averages."):monthly?t(" monthly averages."):rolling?t(" rolling averages."):t(" measurements."))+t(" See history table for exact values."));
}
