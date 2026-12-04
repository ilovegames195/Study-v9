const CHUNK = 8 * 1024 * 1024;
const MAX = 1024 * 1024 * 1024;
const safeHeaders = {"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{...safeHeaders,"Content-Type":"application/json"}});
const fail = (message,status) => json({error:message},status);
const hex = /^[0-9a-f]{64}$/;
const playerName = /^[a-z0-9_-]{1,32}$/;
const uploadId = /^[0-9a-f-]{36}$/;
async function auth(request,env) {
  const name=request.headers.get("X-Player")||"";
  const key=(request.headers.get("Authorization")||"").replace(/^Bearer /,"");
  if (!playerName.test(name)||!hex.test(key)||!env.PLAYER_KEYS) return null;
  let keys;
  try {keys=JSON.parse(env.PLAYER_KEYS)} catch {return null}
  if (!keys || !Object.hasOwn(keys,name) || typeof keys[name]!=="string" || !hex.test(keys[name])) return null;
  let difference=0;
  for(let i=0;i<64;i++) difference |= keys[name].charCodeAt(i)^key.charCodeAt(i);
  return difference===0 ? name : null;
}
async function vault(request,env,url){
  const name=await auth(request,env);
  if(!name) return fail("Player key missing or invalid.",401);
  if(request.headers.get("Origin") && request.headers.get("Origin")!==url.origin) return fail("Origin not allowed.",403);
  const bucket=env.GAME_ASSETS;
  const prefix="private-vault/v1/"+name+"/terraria/";
  const manifestKey=prefix+"manifest.json";
  const path=url.pathname;
  const method=request.method;
  if(path==="/api/vault" && method==="GET"){
    const obj=await bucket.get(manifestKey);
    return json({player:name,archive:obj?await obj.json():null});
  }
  if(path==="/api/vault/begin" && method==="POST"){
    await bucket.delete(manifestKey);
    return json({ok:true});
  }
  const match=path.match(/^\/api\/vault\/chunk\/(0|[1-9][0-9]{0,2})$/);
  if(match){
    const i=Number(match[1]);
    if(i>=MAX/CHUNK) return fail("Chunk outside storage limit.",400);
    const objectKey=prefix+"chunk/"+i;
    if(method==="PUT"){
      const id=request.headers.get("X-Upload-ID")||"";
      const length=Number(request.headers.get("Content-Length"));
      if(!uploadId.test(id)||!Number.isInteger(length)||length<1||length>CHUNK) return fail("Invalid chunk or size.",400);
      const body=await request.arrayBuffer();
      if(body.byteLength!==length) return fail("Wrong chunk length.",400);
      await bucket.put(objectKey,body,{customMetadata:{upload:id}});
      return json({ok:true});
    }
    if(method==="GET"){
      const manifest=await bucket.get(manifestKey);
      if(!manifest) return fail("No completed archive.",404);
      const m=await manifest.json();
      if(i>=m.count) return fail("Chunk not found.",404);
      const obj=await bucket.get(objectKey);
      if(!obj || obj.customMetadata?.upload!==m.id || obj.size!==Math.min(CHUNK,m.size-i*CHUNK)) return fail("Archive changed or is incomplete.",409);
      return new Response(obj.body,{headers:{...safeHeaders,"Content-Type":"application/octet-stream","Content-Length":String(obj.size)}});
    }
  }
  if(path==="/api/vault/finish" && method==="POST"){
    if(Number(request.headers.get("Content-Length"))>2048) return fail("Metadata too large.",413);
    const m=await request.json();
    if(!m||!uploadId.test(m.id||"")||!Number.isSafeInteger(m.size)||m.size<1||m.size>MAX||typeof m.name!=="string"||!/^[a-zA-Z0-9_. -]{1,100}\.(tar|tar\.gz|txt)$/.test(m.name)) return fail("Invalid archive metadata.",400);
    const count=Math.ceil(m.size/CHUNK);
    const list=await bucket.list({prefix:prefix+"chunk/",limit:128,include:["customMetadata"]});
    const objects=new Map(list.objects.map(o=>[o.key,o]));
    for(let i=0;i<count;i++){
      const o=objects.get(prefix+"chunk/"+i);
      if(!o||o.customMetadata?.upload!==m.id||o.size!==Math.min(CHUNK,m.size-i*CHUNK)) return fail("Upload incomplete; try again.",409);
    }
    const stale=list.objects.filter(o=>Number(o.key.slice((prefix+"chunk/").length))>=count).map(o=>o.key);
    if(stale.length) await bucket.delete(stale);
    await bucket.put(manifestKey,JSON.stringify({id:m.id,size:m.size,name:m.name,count}),{httpMetadata:{contentType:"application/json"}});
    return json({ok:true});
  }
  return fail("Not found.",404);
}
const html= String.raw`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Study-v9 | Private storage</title>
<style>body{background:#10141e;color:#e7edf7;font:16px system-ui;margin:0}main{max-width:680px;margin:40px auto;padding:24px}a{color:#9ac5ff}section{background:#1b2333;border:1px solid #38455d;border-radius:14px;padding:22px;margin:20px 0}label{display:block;margin-top:14px}input,button{font:inherit;border-radius:7px;padding:10px;margin:5px 0;color:inherit;background:#10141e;border:1px solid #586783;max-width:100%;box-sizing:border-box}button{background:#244b80;cursor:pointer}button:disabled{opacity:.5}p{line-height:1.55}progress{width:100%}small{color:#aebbd1}</style>
<main><a href="/">Back to Study-v9</a><h1>Private player storage</h1><p>Storage test for personal Terraria archives. Each player uses their own invitation key and their own files. This does not launch the game yet.</p>
<section><form id="login"><label for="player">Player ID</label><input id="player" required pattern="[a-z0-9_\-]{1,32}" autocomplete="off"><label for="key">Invitation key</label><input id="key" type="password" required pattern="[0-9a-f]{64}" autocomplete="off"><br><button>Sign in</button></form><p id="account"></p><button id="logout" hidden>Sign out</button></section>
<section id="storage" hidden><h2>Terraria archive</h2><p>Use only your own legally obtained files where private backup is permitted. For now, test with a harmless .txt file. A new upload replaces the old one. Do not upload on two devices simultaneously.</p><input id="file" type="file" accept=".tar,.gz,.txt"><br><button id="upload">Upload personal archive</button> <button id="restore">Restore test file</button><p><small>Limit: 1 GiB per player. Restore saves a file; automatic game import is not implemented.</small></p><p id="archive"></p></section><progress id="progress" max="1" value="0"></progress><p id="status" role="status" aria-live="polite"></p></main>
<script>
const el=id=>document.getElementById(id);
let account=null,busy=false;
const chunkSize=8388608;
function message(s){el("status").textContent=s}
async function api(path,options={}){
 const res=await fetch("/api/vault"+path,{...options,cache:"no-store",headers:{"X-Player":account.name,"Authorization":"Bearer "+account.key,...options.headers}});
 if(!res.ok){const err=await res.json().catch(()=>({}));throw Error(err.error||"HTTP "+res.status)}
 return res;
}
function lock(v){busy=v;for(const id of ["upload","restore","logout"])el(id).disabled=v;el("login").querySelector("button").disabled=v}
async function refresh(){const data=await (await api("")).json();el("archive").textContent=data.archive?"Stored: "+data.archive.name+" ("+data.archive.size+" bytes)":"No completed archive.";return data.archive}
el("login").onsubmit=async e=>{e.preventDefault();if(busy)return;lock(true);try{account={name:el("player").value,key:el("key").value};el("key").value="";await refresh();el("login").hidden=true;el("storage").hidden=false;el("logout").hidden=false;el("account").textContent="Signed in as "+account.name;message("Signed in.")}catch(e){account=null;message(e.message)}finally{lock(false)}};
el("logout").onclick=()=>{account=null;el("storage").hidden=true;el("logout").hidden=true;el("login").hidden=false;el("account").textContent="";el("archive").textContent="";el("progress").value=0;message("Signed out.")};
el("upload").onclick=async()=>{const f=el("file").files[0];if(!f||f.size<1||f.size>1073741824||!/^[a-zA-Z0-9_. -]{1,100}\.(tar|tar\.gz|txt)$/.test(f.name)){message("Choose a valid .txt, .tar or .tar.gz file under 1 GiB.");return}if(!confirm("Replace your stored archive with "+f.name+"?"))return;lock(true);el("progress").value=0;try{const id=crypto.randomUUID();await api("/begin",{method:"POST"});for(let start=0,i=0;start<f.size;start+=chunkSize,i++){await api("/chunk/"+i,{method:"PUT",headers:{"X-Upload-ID":id},body:f.slice(start,start+chunkSize)});el("progress").value=Math.min(1,(start+chunkSize)/f.size);message("Uploading "+Math.round(el("progress").value*100)+"%")}await api("/finish",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,size:f.size,name:f.name})});await refresh();message("Upload complete.")}catch(e){message(e.message)}finally{lock(false)}};
el("restore").onclick=async()=>{if(!window.showSaveFilePicker){message("File save picker unavailable. Use a supported home browser.");return}lock(true);el("progress").value=0;let out;try{const target=await showSaveFilePicker({suggestedName:"restored-archive"});const m=await refresh();if(!m)throw Error("Nothing stored.");out=await target.createWritable();for(let i=0;i<m.count;i++){const r=await api("/chunk/"+i);const b=await r.arrayBuffer();if(b.byteLength!==Math.min(chunkSize,m.size-i*chunkSize))throw Error("Invalid chunk length");await out.write(b);el("progress").value=(i+1)/m.count}await out.close();out=null;message("Restore complete. This does not import the game.")}catch(e){if(out)await out.abort().catch(()=>{});message(e.message)}finally{lock(false)}};
</script></html>`;
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  try{
   if(url.pathname==="/vault") return new Response(html,{headers:{...safeHeaders,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
   if(url.pathname.startsWith("/api/vault")) return await vault(request,env,url);
   return env.ASSETS.fetch(request);
  }catch(e){return fail("Storage request failed. Check configuration and retry.",500)}
 }
};
