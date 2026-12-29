'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync(require('node:path').join(__dirname,'../static',name),'utf8');
const source=read('i18n.js'),html=read('index.html');
for(const [lang,locale,login,history] of [
  ['de','de-DE','Anmelden','Zielverlauf'],
  ['es','es-ES','Iniciar sesión','Historial de objetivos'],
  ['fr','fr-FR','Se connecter','Historique des objectifs'],
  ['pt-PT','pt-PT','Iniciar sessão','Histórico de objetivos']
]){
  const select={addEventListener(){}};
  const document={documentElement:{},getElementById:()=>select,querySelectorAll:()=>[]};
  const ctx=vm.createContext({document,location:{pathname:'/'},localStorage:{getItem:()=>lang}});
  vm.runInContext(source,ctx);
  const {translations,t}=vm.runInContext('({translations,t})',ctx);
  assert.equal(document.documentElement.lang,lang);
  assert.equal(select.value,lang);
  assert.ok(html.includes('value="'+lang+'"'));
  assert.equal(t('en-GB'),locale);
  assert.equal(t('Sign in'),login);
  assert.equal(t('Goal history'),history);
  assert.equal(t('BMI'),lang==='de'?'BMI':'IMC');
  for(const key of Object.keys(translations['zh-Hans'])){
    const value=translations[lang][key];
    assert.ok(value?.trim(),lang+' missing '+key);
    if(key.startsWith(' '))assert.ok(value.startsWith(' '),key);
    if(key.endsWith(' '))assert.ok(value.endsWith(' '),key);
  }
  for(const [,raw] of html.matchAll(/data-i18n(?:-aria-label|-title|-placeholder)?="([^"]+)"/g)){
    const key=raw.replaceAll('&amp;','&');
    assert.ok(translations[lang][key],lang+' missing '+key);
  }
}
console.log('PASS: German, Spanish, French and European Portuguese labels, locale settings and translation coverage.');
