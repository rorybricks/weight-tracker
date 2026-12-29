'use strict';
// Minimal, dependency-free single-page PDF. Helvetica and optional embedded Chinese text;
// report content is generated from localized labels and numeric summaries.
const TrackerPdf=(()=>{
 const cp1252={'\u202f':32,'−':45,'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159};
 const hex=s=>Array.from(String(s),c=>(cp1252[c]??(c.codePointAt(0)<=255?c.charCodeAt(0):63)).toString(16).padStart(2,'0')).join('');
 // Use the subset's glyph IDs as PDF character IDs. The reverse map preserves
 // text selection and search even on devices without installed Chinese fonts.
 const hex16=n=>n.toString(16).padStart(4,'0');
 function chineseObjects(used){
   const lines=[...used].map(([id,ch])=>'<'+hex16(id)+'> <'+hex16(ch.codePointAt(0))+'>');
   let cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'+
     '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n'+
     '/CMapName /TrackerUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
   while(lines.length){
     const chunk=lines.splice(0,100);
     cmap+=chunk.length+' beginbfchar\n'+chunk.join('\n')+'\nendbfchar\n';
   }
   cmap+='endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
   const bytes=atob(PdfChinese.data);
   return [
     '<< /Type /Font /Subtype /Type0 /BaseFont /NotoSansSC /Encoding /Identity-H /DescendantFonts [8 0 R] /ToUnicode 11 0 R >>',
     '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSansSC /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 9 0 R /DW 1000 /CIDToGIDMap /Identity >>',
     '<< /Type /FontDescriptor /FontName /NotoSansSC /Flags 4 /FontBBox [-100 -300 1100 1100] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 733 /StemV 80 /FontFile2 10 0 R >>',
     '<< /Length '+bytes.length+' /Length1 '+PdfChinese.length+' /Filter /FlateDecode >>\nstream\n'+bytes+'\nendstream',
     '<< /Length '+cmap.length+' >>\nstream\n'+cmap+'endstream'
   ];
 }
 function create(report){
  let cmds='0.09 0.18 0.17 rg\n';
  const used=new Map();
  const text=(x,y,s,size=11,bold=false)=>{
    cmds+='BT 1 0 0 1 '+x+' '+y+' Tm ';
    for(const run of String(s).match(/[\u3000-\uffff]+|[^\u3000-\uffff]+/g)||[]){
      const chinese=run.charCodeAt(0)>=0x3000;
      const encoded=chinese?Array.from(run,ch=>{
        const id=PdfChinese.glyphs[ch];
        used.set(id,ch);
        return hex16(id);
      }).join(''):hex(run);
      cmds+='/'+(chinese?'F3':bold?'F2':'F1')+' '+size+' Tf <'+encoded+'> Tj ';
    }
    cmds+='ET\n';
  };
  const line=(x1,y1,x2,y2)=>{cmds+=x1+' '+y1+' m '+x2+' '+y2+' l S\n';};
  text(42,794,report.title,22,true);text(42,768,report.period,13);text(42,747,report.comparison,10);
  cmds+='0.89 0.93 0.91 rg 42 682 511 48 re f 0.09 0.18 0.17 rg\n';
  text(54,710,report.coverage,13,true);text(54,691,report.previousCoverage,10);
  const x=[42,226,344,460];
  for(let i=0;i<report.headers.length;i++)text(x[i],655,report.headers[i],10,true);
  cmds+='0.72 0.79 0.76 RG 0.7 w\n';line(42,645,553,645);
  for(const [i,row] of report.rows.entries()){
    const y=623-i*29;for(let j=0;j<row.length;j++)text(x[j],y,row[j],11,j===0);
    cmds+='0.89 0.92 0.9 RG 0.5 w\n';line(42,y-10,553,y-10);
  }
  text(42,450,report.chartTitle,13,true);
  const points=report.points||[];
  if(points.length){
    const vals=points.map(p=>p.value),min=Math.min(...vals),max=Math.max(...vals),pad=Math.max((max-min)*.12,.1),low=min-pad,high=max+pad;
    const px=p=>60+(report.toDay===report.fromDay?.5:(p.day-report.fromDay)/(report.toDay-report.fromDay))*486;
    const py=p=>238+(p.value-low)/(high-low)*177;
    cmds+='0.84 0.89 0.86 RG 0.5 w\n';for(let i=0;i<4;i++){let y=238+i*59;line(60,y,546,y);text(42,y+3,(low+(high-low)*i/3).toFixed(1),8);}
    cmds+='0.06 0.42 0.35 RG 1.8 w\n';
    if(points.length>1){cmds+=px(points[0]).toFixed(2)+' '+py(points[0]).toFixed(2)+' m\n';for(const p of points.slice(1))cmds+=px(p).toFixed(2)+' '+py(p).toFixed(2)+' l\n';cmds+='S\n';}
    else{const x=px(points[0]),y=py(points[0]);cmds+='0.06 0.42 0.35 rg '+(x-2)+' '+(y-2)+' 4 4 re f 0.09 0.18 0.17 rg\n';}
    text(60,220,report.fromLabel,9);text(470,220,report.toLabel,9);
  }else text(42,403,report.noData,11);
  if(report.indicators){
    text(42,194,report.indicators.title,11,true);
    const columns=used.size?[42,137,215,275,415]:[42,168,231,298,428];
    [report.indicators.headers,...report.indicators.rows].forEach((row,i)=>{
      const y=177-i*15;
      row.forEach((value,j)=>text(columns[j],y,value,8,i===0||j===0));
    });
    text(42,117,report.indicators.note,9);
  }
  text(42,87,report.footnote,10);text(42,66,report.generated,9);
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R '+(used.size?'/F3 7 0 R ':'')+'>> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Length '+cmds.length+' >>\nstream\n'+cmds+'endstream'
  ];
  if(used.size)objects.push(...chineseObjects(used));
  let pdf='%PDF-1.4\n';const offsets=[0];
  objects.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
  const xref=pdf.length;pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return Uint8Array.from(pdf,c=>c.charCodeAt(0));
 }
 return {create};
})();
if(typeof module!=='undefined')module.exports=TrackerPdf;
