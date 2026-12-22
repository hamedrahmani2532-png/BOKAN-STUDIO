'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../ai-engine/phonetics.js'),'utf8');
function engine(){const context={window:{},Intl,console};vm.runInNewContext(source,context);return context.window.BokanPhonetics}
test('phonetics engine exposes analysis and preserves original text',()=>{const p=engine(),r=p.analyze('سَلَام');assert.equal(r.original,'سَلَام');assert.equal(r.summary.wordCount,1);assert.equal(r.summary.diacriticCount,2);assert.equal(r.words[0].syllables.length,2)});
test('recognizes Persian harakat and shadda',()=>{const p=engine(),r=p.analyze('مُحَمَّد');const names=r.words[0].diacritics.map(x=>x.name);assert.ok(names.includes('ضمه'));assert.ok(names.includes('فتحه'));assert.ok(names.includes('تشدید'))});
test('recognizes Sorani-specific letters and dialect',()=>{const p=engine(),r=p.analyze('ڕۆژێک');assert.equal(r.dialect,'sorani');assert.ok(r.words[0].longVowels.some(x=>x.base==='ۆ'));assert.ok(r.words[0].longVowels.some(x=>x.base==='ێ'))});
test('does not claim certain syllabification for unmarked Persian',()=>{const p=engine(),r=p.analyze('سلام');assert.equal(r.words[0].syllableConfidence,'low');assert.ok(r.limitations[0].includes('واکه‌های کوتاه'))});
test('supports Latin Kurmanji vowel letters',()=>{const p=engine(),r=p.analyze('rojbaş',{dialect:'kurmanji-latin'});assert.equal(r.dialect,'kurmanji-latin');assert.ok(r.words[0].syllables.length>=2)});
test('normalizes Arabic yeh and kaf without removing diacritics',()=>{const p=engine();assert.equal(p.normalize('عليكم'),'علیکم')});