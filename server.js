// ClipDesk Publisher ID — aplikasi demo untuk app review TikTok.
// Node 18+, TANPA dependensi. Env: PORT, BASE_URL, TIKTOK_CLIENT_KEY,
// TIKTOK_CLIENT_SECRET, SESSION_SECRET. DEMO_MOCK=1 hanya untuk uji lokal
// (simulasi, diberi label jelas; JANGAN dipakai untuk demo video review).
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 10000);
const BASE_URL = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, "");
const CLIENT_KEY = process.env.TIKTOK_CLIENT_KEY || "";
const CLIENT_SECRET = process.env.TIKTOK_CLIENT_SECRET || "";
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const MOCK = process.env.DEMO_MOCK === "1";
const SCOPES = ["user.info.basic", "video.upload", "video.publish"];
const REDIRECT_URI = `${BASE_URL}/auth/callback`;
const sessions = new Map(); // sid -> {tokens, state, createdAt}
const CHUNK = 10_000_000;

const esc = (s) => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function sign(v){return crypto.createHmac("sha256",SESSION_SECRET).update(v).digest("hex").slice(0,32);}
function getSession(req,res){
  const m=(req.headers.cookie||"").match(/sid=([a-f0-9]+)\.([a-f0-9]+)/);
  if(m && sign(m[1])===m[2] && sessions.has(m[1])) return sessions.get(m[1]);
  const sid=crypto.randomBytes(16).toString("hex");
  const s={tokens:null,state:null,createdAt:Date.now()};
  sessions.set(sid,s);
  res.setHeader("Set-Cookie",`sid=${sid}.${sign(sid)}; HttpOnly; Path=/; SameSite=Lax${BASE_URL.startsWith("https")?"; Secure":""}`);
  return s;
}
function page(title,body){return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} — ClipDesk Publisher ID</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 16px;line-height:1.55;color:#111}
label{display:block;margin:14px 0 4px;font-weight:600}input[type=text],select,textarea{width:100%;padding:10px;box-sizing:border-box}
button{padding:12px 20px;font-size:16px;margin-top:18px;cursor:pointer;background:#111;color:#fff;border:0;border-radius:8px}
button:disabled{background:#999}.notice{background:#fff3cd;border:1px solid #e6c200;padding:12px;margin:16px 0}
.error{background:#fde8e8;border:1px solid #d00;padding:12px;margin:16px 0}.ok{background:#e6f7e6;border:1px solid #2a7;padding:12px;margin:16px 0}
nav a{margin-right:14px}video{width:100%;max-height:420px;background:#000}</style></head>
<body><nav><a href="/">Home</a><a href="/privacy.html">Privacy Policy</a><a href="/terms.html">Terms of Service</a></nav>
<h1>${esc(title)}</h1>${MOCK?'<div class="notice"><b>LOCAL MOCK MODE</b> — simulated TikTok responses for testing only.</div>':""}${body}</body></html>`;}
function send(res,status,html){res.writeHead(status,{"Content-Type":"text/html; charset=utf-8"});res.end(html);}
function redirect(res,loc){res.writeHead(302,{Location:loc});res.end();}

async function tiktokJson(url,opts={}){
  const r=await fetch(url,opts); const j=await r.json().catch(()=>null);
  if(!j) throw new Error(`TikTok non-JSON response (HTTP ${r.status})`);
  if(j.error && typeof j.error==="object" && j.error.code && j.error.code!=="ok")
    throw new Error(`${j.error.code}: ${j.error.message||""}`);
  if(typeof j.error==="string") throw new Error(`${j.error}: ${j.error_description||""}`);
  return j;
}
const apiPost=(p,token,body)=>tiktokJson(`https://open.tiktokapis.com${p}`,{method:"POST",
  headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json; charset=UTF-8"},body:JSON.stringify(body??{})});

async function creatorInfo(token){
  if(MOCK) return {creator_nickname:"Demo Creator",creator_username:"hardclipz_",
    privacy_level_options:["PUBLIC_TO_EVERYONE","MUTUAL_FOLLOW_FRIENDS","SELF_ONLY"],
    comment_disabled:false,duet_disabled:false,stitch_disabled:false,max_video_post_duration_sec:600};
  return (await apiPost("/v2/post/publish/creator_info/query/",token,{})).data;
}

// Parser multipart sederhana (satu file video + field teks).
function parseMultipart(buf,contentType){
  const boundary=contentType.split("boundary=")[1];
  if(!boundary) throw new Error("multipart boundary missing");
  const sep=Buffer.from("--"+boundary);
  const fields={}; let file=null; let pos=0;
  while(true){
    const start=buf.indexOf(sep,pos); if(start<0) break;
    let p=start+sep.length;
    if(buf[p]===45&&buf[p+1]===45) break;
    if(buf[p]===13&&buf[p+1]===10) p+=2;
    const headEnd=buf.indexOf("\r\n\r\n",p); if(headEnd<0) break;
    const head=buf.slice(p,headEnd).toString("utf8");
    const next=buf.indexOf(sep,headEnd+4); if(next<0) break;
    let data=buf.slice(headEnd+4,next-2); // buang CRLF sebelum boundary
    const name=(head.match(/name="([^"]+)"/)||[])[1];
    const filename=(head.match(/filename="([^"]*)"/)||[])[1];
    if(filename) file={filename,data};
    else if(name) fields[name]=data.toString("utf8");
    pos=next;
  }
  return {fields,file};
}

async function uploadChunks(uploadUrl,filePath,size){
  const total=Math.ceil(size/CHUNK); const h=await fs.promises.open(filePath,"r");
  try{for(let i=0;i<total;i++){
    const start=i*CHUNK,end=Math.min(start+CHUNK,size)-1,len=end-start+1;
    const buf=Buffer.alloc(len); await h.read(buf,0,len,start);
    const r=await fetch(uploadUrl,{method:"PUT",headers:{"Content-Type":"video/mp4",
      "Content-Length":String(len),"Content-Range":`bytes ${start}-${end}/${size}`},body:buf});
    if(!r.ok) throw new Error(`Chunk ${i+1}/${total} failed (HTTP ${r.status})`);
  }}finally{await h.close();}
}

const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,BASE_URL);
    const session=getSession(req,res);

    if(url.pathname==="/"&&req.method==="GET"){
      send(res,200,page("ClipDesk Publisher ID",`
        <p>ClipDesk Publisher ID lets creators send their own edited short videos to their
        TikTok inbox as drafts, or publish them directly, after authorizing their own TikTok account.
        The creator reviews the caption, privacy level, and interaction settings before anything is sent.</p>
        ${session.tokens?`<div class="ok">TikTok account connected.</div><p><a href="/post">Go to the posting screen →</a></p>`
          :`<p><a href="/auth/start"><button>Connect TikTok</button></a></p>`}
        <p><a href="/privacy.html">Privacy Policy</a> · <a href="/terms.html">Terms of Service</a></p>`));
      return;
    }
    if(["/privacy.html","/terms.html","/tiktokX40kmBpYvmlkXja2AnGIQtj5CpBcQSxw.txt"].includes(url.pathname)){
      const f=path.join(ROOT,"public",url.pathname.slice(1));
      const type=url.pathname.endsWith(".txt")?"text/plain":"text/html; charset=utf-8";
      res.writeHead(200,{"Content-Type":type}); res.end(fs.readFileSync(f)); return;
    }
    if(url.pathname==="/healthz"){res.writeHead(200,{"Content-Type":"text/plain"});res.end("ok");return;}

    if(url.pathname==="/auth/start"){
      if(MOCK){session.tokens={access_token:"mock",open_id:"mock"};redirect(res,"/post");return;}
      if(!CLIENT_KEY||!CLIENT_SECRET) throw new Error("TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET belum diatur di environment hosting.");
      session.state=crypto.randomBytes(16).toString("hex");
      const u=new URL("https://www.tiktok.com/v2/auth/authorize/");
      u.searchParams.set("client_key",CLIENT_KEY);
      u.searchParams.set("scope",SCOPES.join(","));
      u.searchParams.set("response_type","code");
      u.searchParams.set("redirect_uri",REDIRECT_URI);
      u.searchParams.set("state",session.state);
      redirect(res,u.toString()); return;
    }
    if(url.pathname==="/auth/callback"){
      const code=url.searchParams.get("code"),state=url.searchParams.get("state");
      if(url.searchParams.get("error")) throw new Error(`TikTok: ${url.searchParams.get("error")} ${url.searchParams.get("error_description")||""}`);
      if(!code||!state||state!==session.state) throw new Error("Callback tidak valid / state tidak cocok. Ulangi Connect TikTok.");
      session.state=null;
      const j=await tiktokJson("https://open.tiktokapis.com/v2/oauth/token/",{method:"POST",
        headers:{"Content-Type":"application/x-www-form-urlencoded"},
        body:new URLSearchParams({client_key:CLIENT_KEY,client_secret:CLIENT_SECRET,code,
          grant_type:"authorization_code",redirect_uri:REDIRECT_URI})});
      session.tokens=j;
      send(res,200,page("Account connected",`<div class="ok">TikTok account connected. Scopes granted: <code>${esc(j.scope||"")}</code></div>
        <p><a href="/post">Continue to the posting screen →</a></p>`)); return;
    }

    if(url.pathname==="/post"&&req.method==="GET"){
      if(!session.tokens){redirect(res,"/auth/start");return;}
      const c=await creatorInfo(session.tokens.access_token);
      const privacy=(c.privacy_level_options||[]).map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join("");
      send(res,200,page("Post to TikTok",`
        <p>Posting as <b>${esc(c.creator_nickname||"")}</b> (@${esc(c.creator_username||"")})</p>
        <form method="post" action="/post" enctype="multipart/form-data">
          <label>Video file (MP4/MOV/WebM)</label>
          <input type="file" name="video" accept="video/mp4,video/quicktime,video/webm" required id="vf">
          <video id="preview" controls style="display:none"></video>
          <label>Mode</label>
          <label><input type="radio" name="mode" value="inbox" checked> Send to TikTok inbox as draft (finish posting in the TikTok app)</label>
          <label><input type="radio" name="mode" value="direct"> Direct Post (publish now; unaudited apps: private account + SELF_ONLY only)</label>
          <label>Caption (Direct Post only, max 2200 characters)</label>
          <textarea name="title" rows="3" maxlength="2200" placeholder="Caption + hashtags"></textarea>
          <label>Privacy level (choose one — no default)</label>
          <select name="privacy_level" required><option value="" selected disabled>— choose —</option>${privacy}</select>
          <label>Interaction settings (off by default)</label>
          <label><input type="checkbox" name="allow_comment" ${c.comment_disabled?"disabled":""}> Allow comments</label>
          <label><input type="checkbox" name="allow_duet" ${c.duet_disabled?"disabled":""}> Allow duet</label>
          <label><input type="checkbox" name="allow_stitch" ${c.stitch_disabled?"disabled":""}> Allow stitch</label>
          <label>Commercial content disclosure (off by default)</label>
          <label><input type="checkbox" name="commercial_toggle" id="ct"> This content promotes something</label>
          <div id="brand-box" style="display:none;margin-left:24px">
            <label><input type="checkbox" name="brand_organic"> Your brand</label>
            <label><input type="checkbox" name="brand_content"> Branded content (paid partnership)</label>
          </div>
          <label><input type="checkbox" name="consent" id="consent" required>
            I confirm this is my own content. By posting, you agree to TikTok's Music Usage Confirmation.</label>
          <button type="submit" id="submitBtn" disabled>Send to TikTok</button>
        </form>
        <script>
          const vf=document.getElementById('vf'),pv=document.getElementById('preview');
          vf.addEventListener('change',()=>{if(vf.files[0]){pv.src=URL.createObjectURL(vf.files[0]);pv.style.display='block';}});
          const ct=document.getElementById('ct'),box=document.getElementById('brand-box');
          ct.addEventListener('change',()=>box.style.display=ct.checked?'block':'none');
          const consent=document.getElementById('consent'),btn=document.getElementById('submitBtn');
          consent.addEventListener('change',()=>btn.disabled=!consent.checked);
        </script>`)); return;
    }

    if(url.pathname==="/post"&&req.method==="POST"){
      if(!session.tokens){redirect(res,"/auth/start");return;}
      const chunks=[]; for await(const ch of req) chunks.push(ch);
      const {fields,file}=parseMultipart(Buffer.concat(chunks),req.headers["content-type"]||"");
      if(fields.consent!=="on") throw new Error("Consent wajib dicentang sebelum mengirim.");
      if(!file||!file.data.length) throw new Error("File video belum dipilih.");
      const mode=fields.mode==="direct"?"direct":"inbox";
      if(mode==="direct"&&!fields.privacy_level) throw new Error("Pilih privacy level dulu (tanpa default).");
      if(mode==="direct"&&!(fields.title||"").trim()) throw new Error("Direct Post butuh caption.");
      const tmp=path.join(os.tmpdir(),`clipdesk-${crypto.randomBytes(6).toString("hex")}.mp4`);
      fs.writeFileSync(tmp,file.data);
      try{
        let publishId,status;
        if(MOCK){publishId="mock-"+Date.now();status=mode==="inbox"?"SEND_TO_USER_INBOX":"PUBLISH_COMPLETE";}
        else{
          const token=session.tokens.access_token, size=file.data.length;
          const total=Math.ceil(size/CHUNK);
          const init=mode==="direct"
            ? await apiPost("/v2/post/publish/video/init/",token,{
                post_info:{title:fields.title.trim(),privacy_level:fields.privacy_level,
                  disable_comment:fields.allow_comment!=="on",disable_duet:fields.allow_duet!=="on",
                  disable_stitch:fields.allow_stitch!=="on",
                  brand_content_toggle:fields.commercial_toggle==="on"&&fields.brand_content==="on",
                  brand_organic_toggle:fields.commercial_toggle==="on"&&fields.brand_organic==="on",is_aigc:false},
                source_info:{source:"FILE_UPLOAD",video_size:size,chunk_size:CHUNK,total_chunk_count:total}})
            : await apiPost("/v2/post/publish/inbox/video/init/",token,{
                source_info:{source:"FILE_UPLOAD",video_size:size,chunk_size:CHUNK,total_chunk_count:total}});
          publishId=init.data.publish_id;
          await uploadChunks(init.data.upload_url,tmp,size);
          status=(await apiPost("/v2/post/publish/status/fetch/",token,{publish_id:publishId})).data.status;
        }
        send(res,200,page("Sent to TikTok",`<div class="ok">Upload complete. publish_id <code>${esc(publishId)}</code>,
          status <b>${esc(status)}</b>.</div>
          ${mode==="inbox"?'<p>Open the TikTok app, tap the inbox notification, add your caption, and post the draft.</p>':""}
          <p><a href="/status?publish_id=${encodeURIComponent(publishId)}">Check status</a> · <a href="/post">Send another</a></p>`));
      }finally{fs.unlinkSync(tmp);}
      return;
    }

    if(url.pathname==="/status"){
      if(!session.tokens){redirect(res,"/auth/start");return;}
      const pid=url.searchParams.get("publish_id")||"";
      const st=MOCK?{status:"SEND_TO_USER_INBOX"}
        :(await apiPost("/v2/post/publish/status/fetch/",session.tokens.access_token,{publish_id:pid})).data;
      send(res,200,page("Status",`<p>publish_id <code>${esc(pid)}</code></p><p>Status: <b>${esc(st.status||"?")}</b></p>
        <pre>${esc(JSON.stringify(st,null,2))}</pre><p><a href="/post">Back to posting</a></p>`)); return;
    }
    send(res,404,page("Not found",'<p><a href="/">Home</a></p>'));
  }catch(err){
    const safe=String(err.message||err).replace(/(Bearer\s+)[A-Za-z0-9._-]+/g,"$1••••");
    send(res,500,page("Error",`<div class="error">${esc(safe)}</div><p><a href="/">Home</a></p>`));
  }
});
server.listen(PORT,()=>console.log(`ClipDesk demo on ${BASE_URL} (mock=${MOCK}) redirect=${REDIRECT_URI}`));
