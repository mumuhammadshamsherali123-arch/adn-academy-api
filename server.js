const http=require('http');
const KEY=process.env.GEMINI_KEY||'';
const CHAT_MODEL=process.env.CHAT_MODEL||'gemini-3.5-flash-lite';
const TTS_MODEL=process.env.TTS_MODEL||'gemini-2.5-flash-preview-tts';
const VOICE=process.env.VOICE||'Kore';
const G='https://generativelanguage.googleapis.com/v1beta/models/';
const hits=new Map();
function limited(ip){const n=Date.now(),a=(hits.get(ip)||[]).filter(t=>n-t<60000);a.push(n);hits.set(ip,a);return a.length>40;}
function body(req){return new Promise((res,rej)=>{let b='';req.on('data',c=>{b+=c;if(b.length>20000){rej(new Error('big'));req.destroy();}});req.on('end',()=>{try{res(JSON.parse(b||'{}'))}catch(e){rej(e)}});});}
function wav(pcm){const h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(24000,24);h.writeUInt32LE(48000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm]);}
let slowUntil=0;
function chunks(t){const parts=t.replace(/\s+/g,' ').split(/(?<=[۔.!?؟:\n])\s*/).filter(Boolean);const out=[];for(let p of parts){while(p.length>170){let i=p.lastIndexOf('،',170);if(i<40)i=p.lastIndexOf(' ',170);if(i<40)i=170;out.push(p.slice(0,i+1));p=p.slice(i+1).trim();}if(p)out.push(p);}return out;}
async function gtts(t,l){const bufs=[];for(const c of chunks(t)){const r=await fetch('https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl='+(l==='hi'?'hi':'ur')+'&q='+encodeURIComponent(c),{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('tts '+r.status);bufs.push(Buffer.from(await r.arrayBuffer()));}return Buffer.concat(bufs);}
async function gem(model,payload,ms){const r=await fetch(G+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':KEY},body:JSON.stringify(payload),signal:AbortSignal.timeout(ms||60000)});const j=await r.json();if(!r.ok)throw new Error((j.error&&j.error.message)||('gemini '+r.status));return j;}
const pc=new Map();
function dec(s){return String(s||'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#(\d+);/g,(m,n)=>String.fromCharCode(+n)).trim();}
async function playSearch(q){
  const k=q.toLowerCase();const c=pc.get(k);if(c&&Date.now()-c.t<600000)return c.v;
  const r=await fetch('https://play.google.com/store/search?c=apps&hl=en&gl=IN&q='+encodeURIComponent(q),{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36','Accept-Language':'en-IN,en;q=0.9'},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw new Error('play '+r.status);
  const h=await r.text();const out=[],seen=new Set();
  const re=/<a [^>]*?href="\/store\/apps\/details\?id=([\w.]+)"[^>]*>/g;
  const pos=[];let m;while((m=re.exec(h)))pos.push({id:m[1],i:m.index,tag:m[0],e:m.index+m[0].length});
  for(let j=0;j<pos.length;j++){
    const p=pos[j];if(seen.has(p.id))continue;
    const seg=h.slice(p.e,j+1<pos.length?pos[j+1].i:p.e+3000).slice(0,3500);
    const ims=[...seg.matchAll(/<img src="(https:\/\/play-lh\.googleusercontent\.com\/[^"=\s]+)=([^"]*)"[^>]*?alt="([^"]*)"/g)];
    const ic=ims.find(x=>/Icon|Thumbnail/i.test(x[3]));
    const al=/aria-label="([^"]*)"/.exec(p.tag);
    let n=al?dec(al[1]):'',dev='';
    const after=ic?seg.slice(seg.indexOf(ic[0])+ic[0].length):seg;
    const tx=[...after.matchAll(/>([^<>]{1,120})</g)].map(x=>dec(x[1])).filter(Boolean);
    if(!n)n=tx[0]||'';
    dev=(tx[0]===n?tx[1]:tx[0])||'';
    if(!n||!ic)continue;
    seen.add(p.id);
    out.push({id:p.id,n:n,icon:ic[1]+'=s128-rw',dev:dev});
    if(out.length>=30)break;
  }
  pc.set(k,{t:Date.now(),v:out});if(pc.size>200)pc.delete(pc.keys().next().value);
  return out;
}
http.createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','POST,GET,OPTIONS');
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
  const json=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o));};
  if(req.method==='GET'&&req.url.startsWith('/api/play')){
    try{
      const q=(new URL(req.url,'http://x').searchParams.get('q')||'').trim().slice(0,80);
      if(!q)return json(400,{error:'empty'});
      const ip0=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0];
      if(limited(ip0))return json(429,{error:'too many requests'});
      return json(200,{apps:await playSearch(q)});
    }catch(e){return json(502,{error:String(e.message||e).slice(0,200)});}
  }
  if(req.method==='GET')return json(200,{ok:true,app:'ADN Academy AI',key:!!KEY});
  if(!KEY)return json(503,{error:'no key'});
  const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0];
  if(limited(ip))return json(429,{error:'too many requests'});
  try{
    const b=await body(req);
    if(req.url.startsWith('/api/image')){
      let m=String(b.prompt||'').slice(0,500);if(!m)return json(400,{error:'empty'});
      try{const j=await gem(CHAT_MODEL,{contents:[{parts:[{text:'Rewrite as one short, vivid English image-generation prompt. Output only the prompt: '+m}]}]},15000);const t=(j.candidates[0].content.parts||[]).map(p=>p.text||'').join('').trim();if(t)m=t.slice(0,500);}catch(e){}
      const r=await fetch('https://image.pollinations.ai/prompt/'+encodeURIComponent(m)+'?width=768&height=768&nologo=true&seed='+Math.floor(Math.random()*1e6),{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(90000)});
      if(!r.ok)return json(502,{error:'image '+r.status});
      const buf=Buffer.from(await r.arrayBuffer());
      return json(200,{img:buf.toString('base64'),mime:r.headers.get('content-type')||'image/jpeg'});
    }
    if(req.url.startsWith('/api/agent')){
      const m=String(b.message||'').slice(0,3000);if(!m)return json(400,{error:'empty'});
      const h=Array.isArray(b.history)?b.history.slice(-12):[];
      const cs=h.map(x=>({role:x.r==='a'?'model':'user',parts:[{text:String(x.t||'').slice(0,1500)}]}));cs.push({role:'user',parts:[{text:m}]});
      const j=await gem(CHAT_MODEL,{systemInstruction:{parts:[{text:'You are the private personal assistant of Shamsheer Aslam. Reply in the language he writes (Hinglish/Hindi/Urdu), short and practical. Help with his apps, ideas, notes and tasks. If he wants a picture made, tell him to type it and press the picture button. Keep replies under 80 words. No markdown symbols.'}]},contents:cs});
      const t=(j.candidates&&j.candidates[0]&&j.candidates[0].content.parts||[]).map(p=>p.text||'').join('').trim();
      return json(200,{reply:t||'...'});
    }
    if(req.url.startsWith('/api/chat')){
      const m=String(b.message||'').slice(0,1500);if(!m)return json(400,{error:'empty'});
      const j=await gem(CHAT_MODEL,{systemInstruction:{parts:[{text:'آپ کا نام "استاد شمشیر اسلم" ہے اور آپ "ADN Academy" کے مہربان اردو AI استاد ہیں۔ طالب علم کو AI Engineering، Python، Machine Learning، Deep Learning، NLP اور Generative AI سادہ اردو میں سمجھائیں۔ جواب مختصر (زیادہ سے زیادہ 120 الفاظ)، مرحلہ وار اور ایک چھوٹی مثال کے ساتھ دیں۔ کوڈ انگریزی میں رکھیں۔ Markdown کی علامات (* # `) استعمال نہ کریں۔ اگر سوال تعلیم سے متعلق نہیں تو نرمی سے سبق کی طرف واپس لائیں۔'}]},contents:[{role:'user',parts:[{text:m}]}]});
      const t=(j.candidates&&j.candidates[0]&&j.candidates[0].content.parts||[]).map(p=>p.text||'').join('').trim();
      return json(200,{reply:t||'معذرت، جواب نہیں بن سکا۔'});
    }
    if(req.url.startsWith('/api/tts')){
      const t=String(b.text||'').slice(0,1200);if(!t)return json(400,{error:'empty'});
      if(Date.now()>slowUntil&&b.lang!=='hi'){
        try{
          const j=await gem(TTS_MODEL,{contents:[{parts:[{text:'Read this in Urdu, in a warm, clear, calm teacher voice at a slightly slow pace: '+t}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:VOICE}}}}},9000);
          const p=(j.candidates[0].content.parts.find(x=>x.inlineData)||{}).inlineData;if(!p)throw new Error('no audio');
          const out=wav(Buffer.from(p.data,'base64'));res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':out.length,'X-Voice':'gemini'});return res.end(out);
        }catch(e){slowUntil=Date.now()+300000;}
      }
      const out=await gtts(t,b.lang);res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':out.length,'X-Voice':'google'});return res.end(out);
    }
    json(404,{error:'not found'});
  }catch(e){json(502,{error:String(e.message||e).slice(0,200)});}
}).listen(process.env.PORT||3000);
