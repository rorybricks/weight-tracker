'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync(require('node:path').join(__dirname,'../static',name),'utf8');
for(const [lang,locale,login,history] of [
  ['zh-Hans','zh-CN','登录','目标历史'],
  ['yue-Hant-HK','zh-HK','登入','目標歷史']
]){
  const select={addEventListener(){}};
  const document={documentElement:{},getElementById:()=>select,querySelectorAll:()=>[]};
  const ctx=vm.createContext({document,location:{pathname:'/'},localStorage:{getItem:()=>lang},atob});
  vm.runInContext(read('i18n.js')+read('pdf-chinese.js')+read('report-pdf.js'),ctx);
  const {translations,t,PdfChinese,TrackerPdf}=vm.runInContext('({translations,t,PdfChinese,TrackerPdf})',ctx);
  assert.equal(document.documentElement.lang,lang);
  assert.equal(select.value,lang);
  assert.ok(read('index.html').includes('value="'+lang+'"'));
  assert.equal(t('en-GB'),locale);
  assert.equal(t('Sign in'),login);
  assert.equal(t('Goal history'),history);
  for(const key of Object.keys(translations.nl)){
    assert.ok(translations[lang][key]?.trim(),lang+' missing '+key);
  }
  for(const value of Object.values(translations[lang])){
    for(const ch of value)if(ch.charCodeAt(0)>=0x3000)assert.ok(PdfChinese.glyphs[ch],lang+' missing glyph '+ch);
  }
  const pdf=Buffer.from(TrackerPdf.create({title:t('Week report'),period:'2026年12月',headers:[],rows:[],
    comparison:'',coverage:'',previousCoverage:'',chartTitle:'',noData:'',footnote:'',generated:''})).toString('latin1');
  assert.ok(pdf.includes('/FontFile2')&&pdf.includes('/ToUnicode'));
  for(const ch of t('Week report'))assert.ok(pdf.includes('<'+ch.charCodeAt(0).toString(16)+'>'));
  const xref=Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref,xref+4),'xref');
}
console.log('PASS: Mandarin and Cantonese coverage, regional formatting and embedded PDF glyphs.');
