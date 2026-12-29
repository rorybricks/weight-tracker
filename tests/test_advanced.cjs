const assert=require('node:assert/strict');
const A=require('../static/advanced.js'),Pdf=require('../static/report-pdf.js');
const data=[
 {date:'2026-10-01',weight:84,fat:25,waist:100},
 {date:'2026-11-20',weight:82,fat:24,waist:99},
 {date:'2026-12-01',weight:80,fat:20,waist:98},
 {date:'2026-12-08',weight:81,fat:null,waist:null},
 {date:'2026-12-15',weight:79,fat:22,waist:97},
 {date:'2026-12-29',weight:78,fat:21,waist:96}];
assert.equal(A.span('2024-02-28','2024-03-01'),3);assert.equal(A.span('2026-02-29','2026-03-01'),0);
let r=A.compare(data,{from:'2026-12-01',to:'2026-12-15'},{from:'2026-11-01',to:'2026-11-30'});
assert.equal(r.first.count,3);assert.equal(r.first.days,15);assert.equal(r.first.consistency,20);
assert.equal(r.first.metrics.weight.average,80);assert.equal(r.first.metrics.fat.count,2);assert.equal(r.first.metrics.fat.average,21);assert.equal(r.first.metrics.weight.change,-1);
assert.equal(r.changes.weight,-2);assert.equal(r.changes.fat,-3);assert.equal(A.summary(data,'2026-01-01','2026-01-02').metrics.weight.average,null);
const tr=w=>A.trends(data,'weight','2026-12-29','2026-12-29',w)[0];
assert.equal(tr(7).rolling,78);assert.equal(tr(14).rolling,78);assert.equal(tr(30).rolling,(80+81+79+78)/4);assert.equal(tr(90).rolling,(84+82+80+81+79+78)/6);
assert.equal(A.trends(data,'fat','2026-12-01','2026-12-29',14).length,3);
assert.deepEqual(A.calendarPeriod('2026-12-29','month','2026-12-29'),{a:{from:'2026-12-01',to:'2026-12-29'},b:{from:'2026-11-01',to:'2026-11-30'}});
assert.deepEqual(A.calendarPeriod('2026-01-01','week','2026-01-02'),{a:{from:'2025-12-29',to:'2026-01-02'},b:{from:'2025-12-22',to:'2025-12-28'}});
assert.deepEqual(A.calendarPeriod('2024-02-29','year','2026-12-29'),{a:{from:'2024-01-01',to:'2024-12-31'},b:{from:'2023-01-01',to:'2023-12-31'}});
const unusual={date:'2026-12-28',weight:95,fat:30,waist:110};
assert(A.checkEntry(unusual,data).some(x=>x.key==='weight'));assert.equal(A.flags(data).length,0);
const p={id:'a',startDate:'2026-12-01',goals:{weight:78,fat:20,waist:null,targetDate:'2026-12-29'},baseline:{weight:80,fat:20,waist:null}};
let e=A.goalEvaluation(p,[p],'a',data,'2026-12-29');
assert.equal(e.reason,'deadline');assert.equal(e.end,'2026-12-29');assert.equal(e.metrics[0].actual,78);assert.equal(e.metrics[0].planned,78);
assert.equal(A.goalEvaluation(p,[p],'a',data,'2026-12-20'),null);
e=A.goalEvaluation(p,[p,{id:'b',startDate:'2026-12-16'}],'b',data,'2026-12-29');assert.equal(e.reason,'replaced');assert.equal(e.end,'2026-12-15');assert.equal(e.metrics[0].actual,79);assert.equal(e.metrics[0].planned,79);
assert.equal(A.goalEvaluation(p,[p,{id:'b',startDate:p.startDate}],'b',data,'2026-12-29').reason,'ambiguous');
const parsed=A.parseCsv('\uFEFFdate,weight_kg,bmi,body_fat_pct,waist_cm,note\r\n2026-12-01,77,25,20,98,"a, b ""quote""\nnext"\r\n2026-12-02,80,25,,,\r\n','2026-12-29');
assert.deepEqual(parsed.errors,[]);assert.equal(parsed.rows[0].note,'a, b "quote"\nnext');assert.equal(parsed.rows[1].fat,null);
assert.equal(A.parseCsv('date;weight_kg;waist_cm\n2026-12-03;81,2;98,5','2026-12-29').rows[0].weight,81.2);
assert.equal(A.parseCsv('date,weight_kg\n2026-12-03,82\n2026-12-03,81','2026-12-29').errors[0].code,'csvDuplicate');
for(const [raw,code] of [['2026-02-30,80','csvDate'],['2026-12-30,80','csvDate'],['2026-12-03,NaN','csvNumber'],['2026-12-03,900','csvNumber'],['2026-12-03','csvColumns']])assert.equal(A.parseCsv('date,weight_kg\n'+raw,'2026-12-29').errors[0].code,code);
assert.throws(()=>A.parseCsv('date,weight\n2026-12-03,81','2026-12-29'),/csvHeader/);
assert.throws(()=>A.parseCsv('date,weight_kg\n2026-12-03,"81','2026-12-29'),/csvSyntax/);
let preview=A.importPreview(data,parsed.rows,false);assert.equal(preview.added,1);assert.equal(preview.duplicates,1);assert.equal(preview.replaced,0);assert.equal(preview.entries.find(e=>e.date==='2026-12-01').weight,80);
preview=A.importPreview(data,parsed.rows,true);assert.equal(preview.replaced,1);assert.equal(preview.entries.find(e=>e.date==='2026-12-01').weight,77);
const patched=A.importPreview([{date:'2026-12-01',weight:80,fat:22,waist:99,note:'keep'}],[{date:'2026-12-01',weight:81}],true).entries[0];assert.equal(patched.note,'keep');assert.equal(patched.fat,22);
const cleared=A.importPreview([patched],[{date:patched.date,weight:81,note:'',fat:null}],true).entries[0];assert.equal(cleared.note,undefined);assert.equal(cleared.fat,null);
const report={title:'Weight Tracker · Maandrapport',period:'1 dec – 29 dec',comparison:'Vergeleken met: november',coverage:'Gemeten dagen: 12/29',previousCoverage:'Vorige periode: 20/30',headers:['Meting','Huidig','Vorig','Verschil'],rows:[['Gewicht','80 kg','82 kg','-2 kg']],chartTitle:'Gewichtstrend',points:[{day:1,value:82},{day:2,value:80}],fromDay:1,toDay:2,fromLabel:'1 dec',toLabel:'2 dec',noData:'Geen metingen',footnote:'Alleen beschikbare metingen.',generated:'Gemaakt op: 29 dec'};
const bytes=Buffer.from(Pdf.create(report)),pdf=bytes.toString('latin1');assert(pdf.startsWith('%PDF-1.4'));assert(pdf.endsWith('%%EOF\n'));
const xref=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(pdf.slice(xref,xref+4),'xref');
const offsets=pdf.slice(xref).match(/\d{10} 00000 n/g);for(const [i,row] of offsets.entries())assert.equal(pdf.slice(Number(row.slice(0,10)),Number(row.slice(0,10))+7),(i+1)+' 0 obj');
if(process.env.TRACKER_PDF_TEST_PATH)require('node:fs').writeFileSync(process.env.TRACKER_PDF_TEST_PATH,bytes);
console.log('PASS: inclusive periods, coverage, sparse rolling trends 7/14/30/90, calendar reports, goal evaluation, review flags, CSV validation/merge, valid PDF xref.');
