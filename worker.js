const CHUNK = 8 * 1024 * 1024;
const MAX = 1024 * 1024 * 1024;
const safeHeaders = {"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{...safeHeaders,"Content-Type":"application/json"}});
const fail = (message,status) => json({error:message},status);
const hex = /^[0-9a-f]{64}$/;
const playerName = /^[a-z0-9_-]{1,32}$/;
const uploadId = /^[0-9a-f-]{36}$/;
const encoder=new TextEncoder();
const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("");
const toHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const sha=async s=>toHex(await crypto.subtle.digest("SHA-256",encoder.encode(s)));
function equal(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function config(env){try{const c=JSON.parse(env.ACCOUNT_CONFIG);return hex.test(c.pepper)&&c.invites&&typeof c.invites==="object"?c:null}catch{return null}}
const accountKey=n=>"private-auth/v1/accounts/"+n;
const sessionKey=n=>"private-auth/v1/sessions/"+n;
async function readJSON(bucket,key){const obj=await bucket.get(key);return obj?await obj.json():null}
async function passwordHash(password,salt,pepper){
 const hmac=await crypto.subtle.importKey("raw",encoder.encode(pepper),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const input=await crypto.subtle.sign("HMAC",hmac,encoder.encode(password));
 const key=await crypto.subtle.importKey("raw",input,"PBKDF2",false,["deriveBits"]);
 return toHex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:encoder.encode(salt),iterations:100000},key,256));
}
function cookie(request){const raw=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("__Host-study_session="));const v=raw?.slice("__Host-study_session=".length)||"";const [name,token,...rest]=v.split(".");return playerName.test(name)&&hex.test(token||"")&&!rest.length?{name,token}:null}
async function auth(request,env){
 const c=cookie(request);if(!c)return null;
 const s=await readJSON(env.GAME_ASSETS,sessionKey(c.name));
 return s&&s.expires>Date.now()&&equal(s.hash,await sha(c.token))?c.name:null;
}
const cookieBase="; Path=/; Secure; HttpOnly; SameSite=Strict";
function sessionResponse(data,value,age){return new Response(JSON.stringify(data),{headers:{...safeHeaders,"Content-Type":"application/json","Set-Cookie":"__Host-study_session="+value+cookieBase+(age===null?"":"; Max-Age="+age)}})}
async function accountRoute(request,env,url){
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return fail("Same-origin POST required.",403);
 if(url.pathname==="/api/account/logout"){
  const n=await auth(request,env);if(n)await env.GAME_ASSETS.delete(sessionKey(n));
  return sessionResponse({ok:true},"",0);
 }
 if(url.pathname==="/api/account/change-password"){
  const name=await auth(request,env);
  if(!name)return fail("Please sign in.",401);
  const cfg=config(env);
  if(!cfg||!env.AUTH_LIMIT)return fail("Account setup is not complete.",503);
  const ip=request.headers.get("CF-Connecting-IP")||"unknown";
  if(!(await env.AUTH_LIMIT.limit({key:"ip:"+ip})).success||!(await env.AUTH_LIMIT.limit({key:"name:"+name})).success)return fail("Too many attempts. Try again in a minute.",429);
  const length=Number(request.headers.get("Content-Length"));
  if(length<1||length>4096||!request.headers.get("Content-Type")?.startsWith("application/json"))return fail("Invalid request.",400);
  const body=await request.json();
  const old=body.currentPassword,newPass=body.newPassword;
  if(typeof old!=="string"||old.length<12||old.length>128||typeof newPass!=="string"||newPass.length<12||newPass.length>128||old===newPass)return fail("Choose a different password of 12–128 characters.",400);
  const obj=await env.GAME_ASSETS.get(accountKey(name));
  if(!obj)return fail("Account not found.",401);
  const record=await obj.json();
  if(!equal(record.hash,await passwordHash(old,record.salt,cfg.pepper)))return fail("Current password is incorrect.",401);
  const salt=randomHex(16),hash=await passwordHash(newPass,salt,cfg.pepper);
  const updated=await env.GAME_ASSETS.put(accountKey(name),JSON.stringify({salt,hash}),{onlyIf:{etagMatches:obj.etag}});
  if(!updated)return fail("Account changed. Sign in again.",409);
  await env.GAME_ASSETS.delete(sessionKey(name));
  return sessionResponse({ok:true},"",0);
 }
 if(!["/api/account/login","/api/account/register"].includes(url.pathname))return fail("Not found.",404);
 const cfg=config(env);if(!cfg||!env.AUTH_LIMIT)return fail("Account setup is not complete.",503);
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 if(!(await env.AUTH_LIMIT.limit({key:"ip:"+ip})).success)return fail("Too many attempts. Try again in a minute.",429);
 if(!request.headers.get("Content-Type")?.startsWith("application/json"))return fail("JSON required.",400);
 const len=Number(request.headers.get("Content-Length"));if(len<1||len>4096)return fail("Invalid request size.",400);
 const body=await request.json();
 const name=typeof body.name==="string"?body.name.trim().toLowerCase():"";
 const pass=body.password;
 if(!playerName.test(name)||name.length<3||typeof pass!=="string"||pass.length<12||pass.length>128)return fail("Use a 3–32 character username and a 12–128 character password.",400);
 if(!(await env.AUTH_LIMIT.limit({key:"name:"+name})).success)return fail("Too many attempts. Try again in a minute.",429);
 const bucket=env.GAME_ASSETS;
 if(url.pathname.endsWith("/register")){
   const invite=Object.hasOwn(cfg.invites,name)?cfg.invites[name]:null;
   if(typeof invite!=="string"||invite.length<16||!equal(invite,body.invite))return fail("Invalid username or invitation.",403);
   const salt=randomHex(16);
   const hash=await passwordHash(pass,salt,cfg.pepper);
   const created=await bucket.put(accountKey(name),JSON.stringify({salt,hash}),{onlyIf:{etagDoesNotMatch:"*"}});
   if(!created)return fail("Account already exists. Sign in instead.",409);
 }else{
   const record=await readJSON(bucket,accountKey(name));
   const hash=await passwordHash(pass,record?.salt||"00000000000000000000000000000000",cfg.pepper);
   if(!record||!equal(record.hash,hash))return fail("Invalid username or password.",401);
 }
 const token=randomHex(32),age=body.remember===true?7*86400:12*3600;
 await bucket.put(sessionKey(name),JSON.stringify({hash:await sha(token),expires:Date.now()+age*1000}));
 return sessionResponse({ok:true,player:name},name+"."+token,body.remember===true?age:null);
}
async function vault(request,env,url,slot='terraria'){
  const name=await auth(request,env);
  if(!name) return fail("Please sign in.",401);
  if((request.method!=="GET" && request.headers.get("Origin")!==url.origin) || (request.headers.get("Origin") && request.headers.get("Origin")!==url.origin)) return fail("Origin not allowed.",403);
  const bucket=env.GAME_ASSETS;
  const prefix="private-vault/v1/"+name+"/"+slot+"/";
  const limit=slot==="terraria-saves"?128*1024*1024:MAX;
  const manifestKey=prefix+"manifest.json";
  const path=slot==="terraria"?url.pathname:url.pathname.replace("/api/vault/"+slot,"/api/vault");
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
    if(i>=limit/CHUNK) return fail("Chunk outside storage limit.",400);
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
    if(Number(request.headers.get("Content-Length"))<1||Number(request.headers.get("Content-Length"))>2048) return fail("Metadata too large.",413);
    const m=await request.json();
    if(!m||!uploadId.test(m.id||"")||!Number.isSafeInteger(m.size)||m.size<1||m.size>limit||typeof m.name!=="string"||!/^[a-zA-Z0-9_. -]{1,100}\.(tar|tar\.gz|txt)$/.test(m.name)) return fail("Invalid archive metadata.",400);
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
async function terrarium(request,env,url){
 if(!["GET","HEAD"].includes(request.method))return fail("Method not allowed.",405);
 if(!await auth(request,env)){
   if(request.headers.get("Sec-Fetch-Dest")==="document")return Response.redirect(url.origin+"/vault",302);
   return fail("Sign in first.",401);
 }
 const base="/games/terraria/";
 if(url.pathname===base.slice(0,-1))return Response.redirect(url.origin+base,302);
 const name=url.pathname.slice(base.length)||"index.html";
 if(!/^[a-zA-Z0-9_./-]{1,180}$/.test(name)||name.split("/").some(x=>x===".."||x==="."||!x))return fail("Invalid runtime path.",400);
 const manifest=await readJSON(env.GAME_ASSETS,"terrarium-index.json");
 if(!manifest)return fail("Private test runtime is not uploaded yet.",503);
 if(!Object.hasOwn(manifest,name))return fail("Runtime file not found.",404);
 const entry=manifest[name];
 if(!entry||!Number.isSafeInteger(entry.offset)||!Number.isSafeInteger(entry.length)||entry.offset<0||entry.length<1||entry.offset+entry.length>200000000)return fail("Invalid runtime index.",500);
 const obj=await env.GAME_ASSETS.get("terrarium-runtime.bin",{range:{offset:entry.offset,length:entry.length}});
 if(!obj)return fail("Private runtime not uploaded.",503);
 const types={"html":"text/html; charset=utf-8","js":"text/javascript; charset=utf-8","mjs":"text/javascript; charset=utf-8","css":"text/css; charset=utf-8","wasm":"application/wasm","json":"application/json","png":"image/png","ico":"image/x-icon","ttf":"font/ttf"};
 const type=types[name.split(".").at(-1)]||"application/octet-stream";
 const headers={...safeHeaders,"Content-Type":type,"Content-Length":String(entry.length),"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp","Cross-Origin-Resource-Policy":"same-origin"};
 return new Response(request.method==="HEAD"?null:obj.body,{headers});
}

async function mkwii(request,env,url,galaxy=false){
 if(!["GET","HEAD"].includes(request.method))return fail("Method not allowed.",405);
 const player=await auth(request,env);
 if(!player){
  if(request.headers.get("Sec-Fetch-Dest")==="document")return Response.redirect(url.origin+"/vault",302);
  return fail("Sign in first.",401);
 }
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==url.origin)return fail("Origin not allowed.",403);
 const base=galaxy?"/games/mario-galaxy/":"/games/mkwii/";
 if(url.pathname===base.slice(0,-1))return Response.redirect(url.origin+base,302);
 let path;
 try{path=(url.pathname.slice(base.length)||"index.html").split("/").map(decodeURIComponent)}catch{return fail("Invalid path.",400)}
 if(path.some(p=>!p||p==="."||p===".."||/[\\/\x00-\x1f\x7f]/.test(p))||encoder.encode(path.join("/")).length>800)return fail("Invalid path.",400);
 const name=path.join("/");
 // Never serve the source WBFS, other accounts' files, or objects outside this prefix.
 if(galaxy&&!/^(?:index\.html|petari\.(?:wasm|js)|shell\.js|audio-worklet\.js|coi-serviceworker\.js|shader-seed\.bin|favicon\.ico|game\.index|(?:game|movies)-\d{3}\.data)$/.test(name))return fail("File not available.",404);
 const key=(galaxy?"mario-galaxy/":"personal-site/")+player+"/"+name;
 const bucket=env.MKWII_ASSETS;
 if(!bucket)return fail("Private Mario Kart Wii storage is not configured.",503);
 const types={html:"text/html; charset=utf-8",js:"text/javascript; charset=utf-8",mjs:"text/javascript; charset=utf-8",css:"text/css; charset=utf-8",wasm:"application/wasm",json:"application/json",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",ico:"image/x-icon",svg:"image/svg+xml",woff:"font/woff",woff2:"font/woff2",ttf:"font/ttf"};
 const headers=new Headers({...safeHeaders,"Content-Type":name.startsWith("disc/")?"application/octet-stream":(types[name.split(".").at(-1).toLowerCase()]||"application/octet-stream"),"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp","Cross-Origin-Resource-Policy":"same-origin","Accept-Ranges":"bytes"});
 let object;
 if(request.method==="HEAD"){
  object=await bucket.head(key);
  if(!object)return fail("Personal game file not uploaded.",404);
  headers.set("Content-Length",String(object.size));
  return new Response(null,{headers});
 }
 const range=request.headers.get("Range");
 try{object=await bucket.get(key,range&&!request.headers.has("If-Range")?{range:request.headers}:undefined)}
 catch(e){
  if(!String(e.message).endsWith("(10039)"))throw e;
  const meta=await bucket.head(key);
  if(!meta)return fail("Personal game file not uploaded.",404);
  headers.set("Content-Range","bytes */"+meta.size);
  return new Response(null,{status:416,headers});
 }
 if(!object)return fail("Personal game file not uploaded.",404);
 const r=object.range;
 let status=200,length=object.size;
 if(r&&Number.isSafeInteger(r.offset)&&Number.isSafeInteger(r.length)&&r.length>0&&r.length<object.size){
  status=206;length=r.length;
  headers.set("Content-Range","bytes "+r.offset+"-"+(r.offset+r.length-1)+"/"+object.size);
 }
 headers.set("Content-Length",String(length));
 return new Response(object.body,{status,headers});
}

const html= String.raw`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Study-v9 | Private storage</title>
<style>body{background:#10141e;color:#e7edf7;font:16px system-ui;margin:0}main{max-width:680px;margin:40px auto;padding:24px}a{color:#9ac5ff}section{background:#1b2333;border:1px solid #38455d;border-radius:14px;padding:22px;margin:20px 0}label{display:block;margin-top:14px}input,button{font:inherit;border-radius:7px;padding:10px;margin:5px 0;color:inherit;background:#10141e;border:1px solid #586783;max-width:100%;box-sizing:border-box}button{background:#244b80;cursor:pointer}button:disabled{opacity:.5}p{line-height:1.55}progress{width:100%}small{color:#aebbd1}</style>
<main><a href="/">Back to Study-v9</a><h1>Private player storage</h1><p>Storage test for personal Terraria archives. Each player uses their own account and their own files. This does not launch the game yet.</p>
<section><form id="login"><label for="player">Username</label><input id="player" name="username" required minlength="3" maxlength="32" pattern="[a-z0-9_\-]{3,32}" autocomplete="username"><label for="key">Password (12 characters minimum)</label><input id="key" name="password" type="password" required minlength="12" maxlength="128" autocomplete="current-password"><div id="inviteBox" hidden><label for="invite">One-time invitation code</label><input id="invite" autocomplete="off"></div><label><input id="remember" type="checkbox"> Remember me on this personal device</label><br><button id="submitLogin">Sign in</button> <button type="button" id="toggleRegister">Create account</button></form><p id="account"></p><button id="logout" hidden>Sign out</button> <button id="changeToggle" type="button" hidden>Change password</button><form id="changeForm" hidden><label for="currentPassword">Current password</label><input id="currentPassword" type="password" autocomplete="current-password" required minlength="12" maxlength="128"><label for="newPassword">New password</label><input id="newPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="128"><label for="confirmPassword">Confirm new password</label><input id="confirmPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="128"><br><button id="changeSubmit">Save new password</button><p><small>Changing your password signs you out. Your stored files are not changed.</small></p></form></section>
<section id="storage" hidden><h2>Terraria archive</h2><p>Use only your own legally obtained files where private backup is permitted. For now, test with a harmless .txt file. A new upload replaces the old one. Do not upload on two devices simultaneously.</p><input id="file" type="file" accept=".tar,.gz,.txt"><br><button id="upload">Upload personal archive</button> <button id="restore">Restore test file</button><p><small>Limit: 1 GiB per player. Restore saves a file; automatic game import is not implemented.</small></p><p id="archive"></p><p><a href="/games/mkwii/">Open your personal Mario Kart Wii build</a> (requires your own authorized PAL runtime and disc files uploaded by the administrator).</p><p><a href="/games/terraria/">Open private Terraria test</a> (requires uploaded runtime and your own Content archive; separate personal browser profile).</p></section><progress id="progress" max="1" value="0"></progress><p id="status" role="status" aria-live="polite"></p></main>
<script>
const el=id=>document.getElementById(id);
let account=null,busy=false,register=false;
const chunkSize=8388608;
function message(s){el("status").textContent=s}
async function api(path,options={}){
 const res=await fetch("/api/vault"+path,{...options,cache:"no-store",credentials:"same-origin",headers:{...options.headers}});
 if(!res.ok){const err=await res.json().catch(()=>({}));throw Error(err.error||"HTTP "+res.status)}
 return res;
}
function lock(v){busy=v;for(const id of ["upload","restore","logout","changeToggle","changeSubmit"])el(id).disabled=v;el("submitLogin").disabled=v;el("toggleRegister").disabled=v}
async function refresh(){const data=await (await api("")).json();account={name:data.player};el("archive").textContent=data.archive?"Stored: "+data.archive.name+" ("+data.archive.size+" bytes)":"No completed archive.";return data.archive}
async function accountRequest(action,body={}){
 const r=await fetch("/api/account/"+action,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||"HTTP "+r.status);return data
}
function signedIn(){el("login").hidden=true;el("storage").hidden=false;el("logout").hidden=false;el("changeToggle").hidden=false;el("account").textContent="Signed in as "+account.name;message("Signed in.")}
function signedOut(){account=null;el("storage").hidden=true;el("logout").hidden=true;el("changeToggle").hidden=true;el("changeForm").hidden=true;el("changeForm").reset();el("login").hidden=false;el("account").textContent="";el("archive").textContent="";el("progress").value=0}
el("toggleRegister").onclick=()=>{register=!register;el("inviteBox").hidden=!register;el("invite").required=register;el("key").autocomplete=register?"new-password":"current-password";el("submitLogin").textContent=register?"Create account":"Sign in";el("toggleRegister").textContent=register?"Back to sign in":"Create account"};
el("login").onsubmit=async e=>{e.preventDefault();if(busy)return;lock(true);try{const payload={name:el("player").value,password:el("key").value,invite:el("invite").value,remember:el("remember").checked};await accountRequest(register?"register":"login",payload);el("key").value="";el("invite").value="";await refresh();signedIn()}catch(e){message(e.message)}finally{lock(false)}};
el("logout").onclick=async()=>{lock(true);try{await accountRequest("logout");signedOut();message("Signed out.")}catch(e){message(e.message)}finally{lock(false)}};
el("changeToggle").onclick=()=>{el("changeForm").hidden=!el("changeForm").hidden;if(el("changeForm").hidden)el("changeForm").reset()};
el("changeForm").onsubmit=async e=>{e.preventDefault();if(busy||!account)return;const currentPassword=el("currentPassword").value,newPassword=el("newPassword").value;if(newPassword!==el("confirmPassword").value){message("New passwords do not match.");return}lock(true);try{await accountRequest("change-password",{currentPassword,newPassword});signedOut();message("Password changed. Sign in with your new password.")}catch(e){message(e.message)}finally{el("changeForm").reset();lock(false)}};
(async()=>{lock(true);try{await refresh();signedIn()}catch(e){signedOut()}finally{lock(false)}})();
el("upload").onclick=async()=>{const f=el("file").files[0];if(!f||f.size<1||f.size>1073741824||!/^[a-zA-Z0-9_. -]{1,100}\.(tar|tar\.gz|txt)$/.test(f.name)){message("Choose a valid .txt, .tar or .tar.gz file under 1 GiB.");return}if(!confirm("Replace your stored archive with "+f.name+"?"))return;lock(true);el("progress").value=0;try{const id=crypto.randomUUID();await api("/begin",{method:"POST"});for(let start=0,i=0;start<f.size;start+=chunkSize,i++){await api("/chunk/"+i,{method:"PUT",headers:{"X-Upload-ID":id},body:f.slice(start,start+chunkSize)});el("progress").value=Math.min(1,(start+chunkSize)/f.size);message("Uploading "+Math.round(el("progress").value*100)+"%")}await api("/finish",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,size:f.size,name:f.name})});await refresh();message("Upload complete.")}catch(e){message(e.message)}finally{lock(false)}};
el("restore").onclick=async()=>{if(!window.showSaveFilePicker){message("File save picker unavailable. Use a supported home browser.");return}lock(true);el("progress").value=0;let out;try{const target=await showSaveFilePicker({suggestedName:"restored-archive"});const m=await refresh();if(!m)throw Error("Nothing stored.");out=await target.createWritable();for(let i=0;i<m.count;i++){const r=await api("/chunk/"+i);const b=await r.arrayBuffer();if(b.byteLength!==Math.min(chunkSize,m.size-i*chunkSize))throw Error("Invalid chunk length");await out.write(b);el("progress").value=(i+1)/m.count}await out.close();out=null;message("Restore complete. This does not import the game.")}catch(e){if(out)await out.abort().catch(()=>{});message(e.message)}finally{lock(false)}};
</script></html>`;
function vaultPage(slot){
 const nav='<nav class="vault-nav"><a href="/vault">Terraria assets</a> · <a href="/vault/terraria-saves">Terraria save backups</a> · <a href="/vault/stardew">Stardew Valley storage</a></nav>';
 let page=html.replace('<h1>Private player storage</h1>','<h1>Private player storage</h1>'+nav);
 if(slot==="terraria")return page.replace("Storage test for personal Terraria archives. Each player uses their own account and their own files. This does not launch the game yet.","Personal Terraria asset storage. After uploading your own compatible Content archive, open the private game test below. Use a separate browser profile for each player.");
 const isSaves=slot==="terraria-saves";
 const title=isSaves?"Terraria save backups":"Stardew Valley personal archives";
 const desc=isSaves?"Back up your own exported character and world save archive. Restore it manually on a personal device; live save sync is not enabled.":"Private storage for a personal Stardew Valley archive. No Stardew browser runtime is connected yet.";
 page=page.replace('<h2>Terraria archive</h2>','<h2>'+title+'</h2>')
 .replace('Storage test for personal Terraria archives. Each player uses their own account and their own files. This does not launch the game yet.',desc)
 .replace('Use only your own legally obtained files where private backup is permitted. For now, test with a harmless .txt file. A new upload replaces the old one. Do not upload on two devices simultaneously.','Use only your own files where backup is permitted. Test with a harmless .txt file first. Uploading replaces only this storage slot. Do not upload on two devices simultaneously.')
 .replace('Restore test file','Restore archive')
 .replace('Limit: 1 GiB per player. Restore saves a file; automatic game import is not implemented.',(isSaves?'Limit: 128 MiB':'Limit: 1 GiB')+' for this storage slot. Restore saves a file locally.')
 .replace('<p><a href="/games/terraria/">Open private Terraria test</a> (requires uploaded runtime and your own Content archive; separate personal browser profile).</p>','')
 .replace('fetch("/api/vault"+path','fetch("/api/vault/'+slot+'"+path');
 if(isSaves)page=page.replace('f.size>1073741824','f.size>134217728').replace('under 1 GiB.','under 128 MiB.');
 return page;
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  try{
   if(url.pathname==="/games/mario-galaxy"||url.pathname.startsWith("/games/mario-galaxy/")) return await mkwii(request,env,url,true);
   if(url.pathname==="/games/mkwii"||url.pathname.startsWith("/games/mkwii/")) return await mkwii(request,env,url);
   if(url.pathname==="/games/terraria"||url.pathname.startsWith("/games/terraria/")) return await terrarium(request,env,url);
   if(["/vault","/vault/stardew","/vault/terraria-saves"].includes(url.pathname)) return new Response(vaultPage(url.pathname.split("/")[2]||"terraria"),{headers:{...safeHeaders,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
   if(url.pathname.startsWith("/api/account/")) return await accountRoute(request,env,url);
   for(const slot of ["stardew","terraria-saves"]){const base="/api/vault/"+slot;if(url.pathname===base||url.pathname.startsWith(base+"/"))return await vault(request,env,url,slot);}
   if(url.pathname==="/api/vault"||url.pathname.startsWith("/api/vault/")) return await vault(request,env,url);
   return env.ASSETS.fetch(request);
  }catch(e){return fail("Storage request failed. Check configuration and retry.",500)}
 }
};
