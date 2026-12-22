(()=>{'use strict';
const MARKS={
 '\u064e':{name:'فتحه',sound:'a',kind:'short-vowel'},
 '\u0650':{name:'کسره',sound:'e/i',kind:'short-vowel'},
 '\u064f':{name:'ضمه',sound:'o/u',kind:'short-vowel'},
 '\u0652':{name:'سکون',sound:'no-vowel',kind:'closure'},
 '\u0651':{name:'تشدید',sound:'gemination',kind:'consonant'},
 '\u064b':{name:'تنوین فتح',sound:'an',kind:'tanwin'},
 '\u064c':{name:'تنوین ضم',sound:'on',kind:'tanwin'},
 '\u064d':{name:'تنوین کسر',sound:'en',kind:'tanwin'},
 '\u0653':{name:'مد',sound:'lengthening',kind:'length'},
 '\u0654':{name:'همزه بالا',sound:'hamza',kind:'hamza'},
 '\u0655':{name:'همزه پایین',sound:'hamza',kind:'hamza'}
};
const PERSIAN_LETTERS=new Set(Array.from('ءاآبپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی'));
const SORANI_EXTRA=new Set(Array.from('ڕڵێۆڤ'));
const LONG=new Set(Array.from('اآوویێۆ'));
const MARK_RE=/[\u064B-\u065F\u0670\u06D6-\u06ED]/u;
const ARABIC_KAF=/ك/g, ARABIC_YEH=/ي/g;
function normalize(s){return String(s??'').normalize('NFC').replace(ARABIC_KAF,'ک').replace(ARABIC_YEH,'ی').replace(/\u0640/g,'')}
function graphemes(s){
 if(typeof Intl!=='undefined'&&Intl.Segmenter)return [...new Intl.Segmenter('fa',{granularity:'grapheme'}).segment(s)].map(x=>x.segment);
 return Array.from(s).reduce((a,ch)=>{if(MARK_RE.test(ch)&&a.length)a[a.length-1]+=ch;else a.push(ch);return a},[]);
}
function baseOf(g){return Array.from(g).find(ch=>!MARK_RE.test(ch))||g}
function marksOf(g){return Array.from(g).filter(ch=>MARKS[ch]).map(ch=>({...MARKS[ch],codepoint:'U+'+ch.codePointAt(0).toString(16).toUpperCase()}))}
function detectScript(text){
 const chars=Array.from(text),arabic=chars.filter(c=>/[\u0600-\u06FF]/u.test(c)).length,latin=chars.filter(c=>/[A-Za-z]/.test(c)).length;
 return latin>arabic?'latin':'arabic';
}
function classifyDialect(text,requested){
 if(requested&&requested!=='auto')return requested;
 const b=Array.from(text);
 if(b.some(c=>SORANI_EXTRA.has(c)))return 'sorani';
 return detectScript(text)==='latin'?'kurmanji-latin':'persian-or-sorani';
}
function vowelType(g,dialect){
 const b=baseOf(g),m=marksOf(g);
 const short=m.find(x=>x.kind==='short-vowel'||x.kind==='tanwin');
 if(short)return {type:'short',sound:short.sound,source:'written-diacritic'};
 if(dialect==='kurmanji-latin'&&/[aeiouêîû]/i.test(b))return {type:'vowel',sound:b.toLowerCase(),source:'written-letter'};
 if(LONG.has(b))return {type:'long',sound:({ا:'â/ā',آ:'â',و:'û/ū or w',ی:'î/ī or y',ێ:'ê',ۆ:'o'})[b]||b,source:'orthographic-letter',ambiguous:['و','ی'].includes(b)};
 return null;
}
function syllabifyMarked(gs,dialect){
 const nuclei=[];
 for(let i=0;i<gs.length;i++){const v=vowelType(gs[i],dialect);if(!v)continue;const previous=i>0?marksOf(gs[i-1]).some(m=>m.kind==='short-vowel'):false;if(LONG.has(baseOf(gs[i]))&&previous){if(nuclei.length)nuclei[nuclei.length-1].v={...nuclei[nuclei.length-1].v,long:true};continue}nuclei.push({i,v})}
 if(!nuclei.length)return {syllables:[],confidence:'low',reason:'در این واژه هستهٔ واکه‌ایِ آشکار پیدا نشد؛ واکه‌های کوتاه ممکن است در خط نوشته نشده باشند.'};
 const cuts=[0];
 for(let n=0;n<nuclei.length-1;n++){
  const left=nuclei[n].i,right=nuclei[n+1].i,gap=right-left-1;
  let cut=left+1;
  if(gap>0)cut=left+1+Math.floor(gap/2);
  cuts.push(cut);
 }
 cuts.push(gs.length);
 const syllables=[];
 for(let i=0;i<cuts.length-1;i++){
  const part=gs.slice(cuts[i],cuts[i+1]);
  const nucleus=nuclei[i];
  syllables.push({text:part.join(''),nucleus:gs[nucleus.i],vowel:nucleus.v.sound,vowelSource:nucleus.v.source,position:i+1});
 }
 return {syllables,confidence:nuclei.every(x=>x.v.source==='written-diacritic'||(x.v.source==='written-letter'&&!x.v.ambiguous))?'medium':'low',reason:'مرزبندی هجایی بر پایهٔ واکه‌های نوشته‌شده است؛ خوشه‌های همخوانی و تلفظ گفتاری باید با واژه‌نامه و گویش بازبینی شوند.'};
}
function analyzeWord(raw,dialect){
 const gs=graphemes(raw),letters=gs.map((g,index)=>({grapheme:g,base:baseOf(g),index:index+1,diacritics:marksOf(g)}));
 const diacritics=letters.flatMap(x=>x.diacritics.map(m=>({letter:x.grapheme,...m})));
 const longVowels=letters.filter(x=>LONG.has(x.base)).map(x=>({letter:x.grapheme,base:x.base,role:'واکهٔ بلند یا حرفِ دارای نقش دوگانه'}));
 const hasShort=diacritics.some(x=>x.kind==='short-vowel'||x.kind==='tanwin');
 const syllable=syllabifyMarked(gs,dialect);
 const unknown=letters.filter(x=>/[\u0600-\u06FF]/u.test(x.base)&&!PERSIAN_LETTERS.has(x.base)&&!SORANI_EXTRA.has(x.base)&&!/[0-9]/.test(x.base));
 return {text:raw,graphemes:letters,diacritics,longVowels,syllables:syllable.syllables,syllableConfidence:syllable.confidence,syllableNote:syllable.reason,shortVowelsExplicit:hasShort,unrecognizedArabicLetters:unknown.map(x=>x.base)};
}
function analyze(input,options={}){
 const original=String(input??''),text=normalize(original).trim(),dialect=classifyDialect(text,options.dialect||'auto');
 const words=text.split(/(\s+)/u).filter(Boolean).map(part=>/^\s+$/u.test(part)?{separator:part}:analyzeWord(part,dialect));
 const all=words.filter(x=>!x.separator),marks=all.flatMap(w=>w.diacritics);
 const explicit=all.filter(w=>w.shortVowelsExplicit).length,unmarked=all.length-explicit;
 const dialectLabel=({persian:'فارسی',sorani:'کوردی سورانی',kurmanji:'کوردی کرمانجی لاتین','persian-or-sorani':'عربی‌خط؛ فارسی/سورانی نیازمند تعیین گویش','kurmanji-latin':'کوردی کرمانجی لاتین'})[dialect]||dialect;
 return {original,normalized:text,dialect,dialectLabel,script:detectScript(text),words,summary:{wordCount:all.length,graphemeCount:all.reduce((n,w)=>n+w.graphemes.length,0),diacriticCount:marks.length,explicitShortVowelWords:explicit,wordsWithUnwrittenOrUncertainVowels:unmarked},limitations:['در فارسی و سورانی، واکه‌های کوتاه معمولاً نوشته نمی‌شوند؛ بدون حرکت‌گذاری یا واژه‌نامه، هجابندی قطعی ممکن نیست.','حروفی مانند و و ی بسته به بافت می‌توانند نقش واکه یا همخوان داشته باشند.','تشخیص تلفظ دقیق، تکیه و گونهٔ گفتاری به گویش، بافت جمله و واژه‌نامهٔ معتبر نیاز دارد.']};
}
function format(result){
 const lines=[result.dialectLabel+' · '+result.summary.wordCount+' واژه · '+result.summary.graphemeCount+' نویسه پایه','نشانه‌های حرکتی: '+(result.summary.diacriticCount||0)];
 for(const w of result.words){if(w.separator)continue;const marks=w.diacritics.map(x=>x.name+' ('+x.sound+')');const syl=w.syllables.length?w.syllables.map(x=>x.text).join(' | '):'هجابندی قطعی نیست؛ حرکت‌گذاری/واژه‌نامه لازم است';lines.push('«'+w.text+'» → '+syl);if(marks.length)lines.push('  حرکت‌ها: '+marks.join('، '));}
 lines.push('یادآوری: '+result.limitations[0]);return lines.join('\n');
}
window.BokanPhonetics={analyze,format,normalize,graphemes,version:'0.1.0'};
})();