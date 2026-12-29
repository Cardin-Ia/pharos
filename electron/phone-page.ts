/** The built-in icons as SVG text. The build script fills this in. */
declare const __ICONS__: Record<string, string>
const icons = typeof __ICONS__ === 'undefined' ? {} : __ICONS__

/** The whole phone deck in one page: it pairs, shows the buttons that may be pressed, and says what the computer is up to. */
export const phonePage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Pharos deck</title>
<style>
:root{--bg:#04171c;--surface:#0d2b31;--ink:#eaf4f1;--accent:#ffc861;color-scheme:dark light}
*{box-sizing:border-box;margin:0;-webkit-tap-highlight-color:transparent}
body{min-height:100dvh;display:flex;flex-direction:column;padding:max(18px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(18px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));background:var(--bg);color:var(--ink);font:500 16px/1.4 system-ui,sans-serif}
button,input{font:inherit;color:inherit;border:0}
[hidden]{display:none!important}
#pair{margin:auto auto 0;width:min(340px,100%);display:grid;grid-template-columns:minmax(0,1fr);gap:16px}#pair:not([hidden])~#say{width:min(340px,100%);margin:14px auto auto}
h1{font-size:1.7rem;line-height:1.1;letter-spacing:-.03em}
label{display:grid;gap:6px;font-size:.9rem;opacity:.95}
input{width:100%;min-width:0;height:54px;padding:0 16px;border-radius:14px;background:var(--surface);font-size:1.1rem}
#code{font-size:1.9rem;font-weight:700;letter-spacing:.24em;font-variant-numeric:tabular-nums}
.go{height:54px;border-radius:27px;background:var(--accent);color:#101418;font-weight:700}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
#say{min-height:1.4em;font-size:.95rem}
#deck{flex:1;display:flex;flex-direction:column;gap:18px}
header{display:flex;align-items:baseline;gap:14px;min-height:48px}
header b{font-size:2.6rem;line-height:1;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
header p{flex:1;min-width:0;text-align:right;font-size:.95rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#timer{color:var(--accent);font-weight:700;font-variant-numeric:tabular-nums}
#keys{flex:1;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(140px,44%),1fr));grid-auto-rows:minmax(108px,150px);gap:12px;align-content:start}
.key{display:grid;place-content:center;justify-items:center;gap:10px;padding:10px;border-radius:22px;background:radial-gradient(80% 70% at 50% 40%,color-mix(in oklab,var(--k) 26%,transparent),transparent),var(--surface);box-shadow:inset 0 1px 0 rgb(255 255 255/.16);font-weight:650;touch-action:manipulation;transition:scale 90ms,box-shadow 200ms;overflow-wrap:anywhere;user-select:none;-webkit-user-select:none}
.key span{color:color-mix(in oklab,var(--k) 82%,var(--ink));height:34px;font-size:30px;line-height:34px}
.key svg,.key img{width:34px;height:34px;border-radius:8px}
.key:active{scale:.95}.key.ok{box-shadow:inset 0 0 0 3px var(--k)}.key.no{box-shadow:inset 0 0 0 3px #ff8a78}
@media(prefers-reduced-motion:reduce){.key{transition:none}.key:active{scale:none}}
</style></head><body>
<form id="pair" hidden><h1>Use this as your deck</h1><p>Type the code that Pharos shows in Settings, Phone.</p>
<label>Code<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
<label>Name for this device<input id="name" maxlength="40" autocomplete="off"></label>
<button class="go">Pair</button></form>
<main id="deck" hidden><header><b id="clock"></b><p><span id="timer"></span> <span id="next"></span></p></header><div id="keys"></div></main>
<p id="say" role="status"></p>
<script>
const ICONS=${JSON.stringify(icons).replace(/</g, '\\u003c')};
const $=(id)=>document.getElementById(id),KEY='pharos:phone';
let state=null,token=localStorage.getItem(KEY),wait=1000;
$('name').value=/iPad/.test(navigator.userAgent)?'iPad':/iPhone/.test(navigator.userAgent)?'iPhone':/Android/.test(navigator.userAgent)?'Android':'Tablet';
const say=(t)=>{$('say').textContent=t};
const api=(path,options={})=>fetch(path,{...options,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(options.body?{'Content-Type':'application/json'}:{})}});
function show(paired){$('pair').hidden=paired;$('deck').hidden=!paired}
function forget(text){token=null;localStorage.removeItem(KEY);show(false);say(text||'')}
const color=(c,d)=>/^#[0-9a-f]{6}$/i.test(c)?c:d;
function art(name){
  const s=document.createElement('span');s.setAttribute('aria-hidden','true');
  if(Object.hasOwn(ICONS,name))s.innerHTML=ICONS[name];
  else if(/^data:image\\/(png|jpeg|webp);base64,/.test(name)){const i=new Image();i.src=name;s.append(i)}
  else s.textContent=name;
  return s}
let drawn='';
function draw(){
  if(!state)return;
  const t=state.theme||{},r=document.documentElement.style;
  for(const k of ['bg','surface','ink','accent'])if(color(t[k]))r.setProperty('--'+k,t[k]);
  const sign=JSON.stringify(state.buttons);
  if(sign!==drawn){drawn=sign;$('keys').replaceChildren(...state.buttons.map((b)=>{
    const e=document.createElement('button');e.type='button';e.className='key';e.style.setProperty('--k',color(b.color,'#ffc861'));
    e.append(art(b.icon),b.label);
    e.onclick=async()=>{const ok=await api('/api/press',{method:'POST',body:JSON.stringify({id:b.id})}).then((r)=>{if(r.status===401)forget('This device was removed. Pair it again.');return r.ok},()=>false);
      navigator.vibrate?.(ok?12:[30,40,30]);e.classList.add(ok?'ok':'no');setTimeout(()=>e.classList.remove('ok','no'),700)};
    return e}))}
  say(state.buttons.length?'':'No buttons yet. In Pharos, edit a button and turn on "Show on paired phones".');
  $('next').textContent=state.next||'';tick()}
function tick(){
  const d=new Date(),h=d.getHours(),m=String(d.getMinutes()).padStart(2,'0');
  $('clock').textContent=(state?.time24?String(h).padStart(2,'0'):h%12||12)+':'+m;
  const t=state?.timer,ms=t?Math.max(0,t.running?t.endsAt-Date.now():t.endsAt):0;
  $('timer').textContent=t?Math.floor(ms/6e4)+':'+String(Math.floor(ms%6e4/1e3)).padStart(2,'0'):''}
setInterval(tick,1000);
async function listen(){
  if(!token)return show(false);
  show(true);
  try{
    const r=await api('/api/events');
    if(r.status===401)return forget('This device was removed. Pair it again.');
    if(!r.ok)throw 0;
    wait=1000;say('');
    const read=r.body.pipeThrough(new TextDecoderStream()).getReader();let text='';
    for(;;){const {done,value}=await read.read();if(done)break;text+=value;let i;
      while((i=text.indexOf('\\n\\n'))>=0){const part=text.slice(0,i);text=text.slice(i+2);
        const data=part.split('\\n').filter((l)=>l.startsWith('data:')).map((l)=>l.slice(5)).join('\\n');
        if(data){state=JSON.parse(data);draw()}}}
  }catch{}
  if(!token)return;
  say('Looking for Pharos on your computer');setTimeout(listen,wait);wait=Math.min(wait*2,15000)}
$('pair').onsubmit=async(e)=>{e.preventDefault();say('Pairing');
  const r=await api('/api/pair',{method:'POST',body:JSON.stringify({code:$('code').value.replace(/\\D/g,''),name:$('name').value.trim()||'Phone'})}).catch(()=>null);
  if(!r)return say('Pharos did not answer. Is it still open?');
  if(r.status===429)return say('Too many tries. Ask Pharos for a new code.');
  if(!r.ok)return say('That code is not right, or it has changed.');
  token=(await r.json()).token;localStorage.setItem(KEY,token);listen()};
listen();
</script></body></html>`
