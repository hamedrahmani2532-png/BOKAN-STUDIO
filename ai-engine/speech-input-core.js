(()=>{'use strict';
function normalize(value){return String(value||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/\s+/g,' ').trim().toLowerCase()}
function createTranscriptBuffer(){
 let committed=[],session=new Map(),submitted=false;
 const text=()=>committed.join(' ').replace(/\s+/g,' ').trim();
 function commitSession(){
  const parts=[...session.entries()].sort((a,b)=>a[0]-b[0]).map(([,value])=>value);
  session.clear();
  for(const part of parts){const value=String(part||'').replace(/\s+/g,' ').trim();if(!value)continue;
   if(normalize(value)!==normalize(committed[committed.length-1]||''))committed.push(value);
  }
  return text();
 }
 function update(event){
  const results=event?.results||[];
  let interim=[];
  for(let i=0;i<results.length;i++){
   const result=results[i],value=String(result?.[0]?.transcript||'').trim();
   if(!value)continue;
   if(result.isFinal)session.set(i,value);else interim.push(value);
  }
  const finalText=[...session.entries()].sort((a,b)=>a[0]-b[0]).map(([,v])=>v).join(' ').replace(/\s+/g,' ').trim();
  return {finalText,interimText:interim.join(' ').trim(),displayText:[finalText,interim.join(' ').trim()].filter(Boolean).join(' ').trim()};
 }
 function finish(){commitSession();if(submitted)return '';submitted=true;return text()}
 function reset(){committed=[];session.clear();submitted=false}
 return {update,commitSession,finish,reset,getText:text};
}
window.BokanSpeechInputCore={createTranscriptBuffer};
})();