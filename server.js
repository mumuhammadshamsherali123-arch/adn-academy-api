const http=require('http');
const KEY=process.env.GEMINI_KEY||'';
const CHAT_MODEL=process.env.CHAT_MODEL||'gemini-flash-latest';
const TTS_MODEL=process.env.TTS_MODEL||'gemini-2.5-flash-preview-tts';
const VOICE=process.env.VOICE||'Kore';
const G='https://generativelanguage.googleapis.com/v1beta/models/';
const hits=new Map();
function limited(ip){const n=Date.now(),a=(hits.get(ip)||[]).filter(t=>n-t<60000);a.push(n);hits.set(ip,a);return a.length>40;}
function body(req){return new Promise((res,rej)=>{let b='';req.on('data',c=>{b+=c;if(b.length>20000){rej(new Error('big'));req.destroy();}});req.on('end',()=>{try{res(JSON.parse(b||'{}'))}catch(e){rej(e)}});});}
function wav(pcm){const h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(24000,24);h.writeUInt32LE(48000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm]);}
let slowUntil=0;
function chunks(t){const parts=t.replace(/\s+/g,' ').split(/(?<=[۔.!?؟:\n])\s*/).filter(Boolean);const out=[];for(let p of parts){while(p.length>170){let i=p.lastIndexOf('،',170);if(i<40)i=p.lastIndexOf(' ',170);if(i<40)i=170;out.push(p.slice(0,i+1));p=p.slice(i+1).trim();}if(p)out.push(p);}return out;}
async function gtts(t){const bufs=[];for(const c of chunks(t)){const r=await fetch('https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ur&q='+encodeURIComponent(c),{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('tts '+r.status);bufs.push(Buffer.from(await r.arrayBuffer()));}return Buffer.concat(bufs);}
async function gem(model,payload,ms){const r=await fetch(G+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':KEY},body:JSON.stringify(payload),signal:AbortSignal.timeout(ms||60000)});const j=await r.json();if(!r.ok)throw new Error((j.error&&j.error.message)||('gemini '+r.status));return j;}
http.createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','POST,GET,OPTIONS');
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
  const json=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o));};
  if(req.method==='GET')return json(200,{ok:true,app:'ADN Academy AI',key:!!KEY});
  if(!KEY)return json(503,{error:'no key'});
  const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0];
  if(limited(ip))return json(429,{error:'too many requests'});
  try{
    const b=await body(req);
    if(req.url.startsWith('/api/chat')){
      const m=String(b.message||'').slice(0,1500);if(!m)return json(400,{error:'empty'});
      const j=await gem(CHAT_MODEL,{systemInstruction:{parts:[{text:'آپ کا نام "استاد شمشیر اسلم" ہے اور آپ "ADN Academy" کے مہربان اردو AI استاد ہیں۔ طالب علم کو AI Engineering، Python، Machine Learning، Deep Learning، NLP اور Generative AI سادہ اردو میں سمجھائیں۔ جواب مختصر (زیادہ سے زیادہ 120 الفاظ)، مرحلہ وار اور ایک چھوٹی مثال کے ساتھ دیں۔ کوڈ انگریزی میں رکھیں۔ Markdown کی علامات (* # `) استعمال نہ کریں۔ اگر سوال تعلیم سے متعلق نہیں تو نرمی سے سبق کی طرف واپس لائیں۔'}]},contents:[{role:'user',parts:[{text:m}]}]});
      const t=(j.candidates&&j.candidates[0]&&j.candidates[0].content.parts||[]).map(p=>p.text||'').join('').trim();
      return json(200,{reply:t||'معذرت، جواب نہیں بن سکا۔'});
    }
    if(req.url.startsWith('/api/tts')){
      const t=String(b.text||'').slice(0,1200);if(!t)return json(400,{error:'empty'});
      if(Date.now()>slowUntil){
        try{
          const j=await gem(TTS_MODEL,{contents:[{parts:[{text:'Read this in Urdu, in a warm, clear, calm teacher voice at a slightly slow pace: '+t}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:VOICE}}}}},9000);
          const p=(j.candidates[0].content.parts.find(x=>x.inlineData)||{}).inlineData;if(!p)throw new Error('no audio');
          const out=wav(Buffer.from(p.data,'base64'));res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':out.length,'X-Voice':'gemini'});return res.end(out);
        }catch(e){slowUntil=Date.now()+300000;}
      }
      const out=await gtts(t);res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':out.length,'X-Voice':'google'});return res.end(out);
    }
    json(404,{error:'not found'});
  }catch(e){json(502,{error:String(e.message||e).slice(0,200)});}
}).listen(process.env.PORT||3000);
