const ANTHROPIC_SDK = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.9.0/+esm";
const GOOGLE_SDK = "https://cdn.jsdelivr.net/npm/@google/genai@3.4.0/+esm";

import { cloudReady, rpc, randomId, withRuntime } from "./runtime.js";

const $ = (id) => document.getElementById(id);
const STORE = "kiln.projects.v1";
const CLAUDE_MODEL = "claude-opus-5-5";
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

/* ---------- Storage (every access guarded: private windows can throw) ---------- */
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

/* ---------- AI provider settings ---------- */
const PROVIDERS = {
  google: { label: "Google Gemini", keyStore: "kiln.googleKey", placeholder: "AIza…" },
  anthropic: { label: "Anthropic Claude", keyStore: "kiln.apiKey", placeholder: "sk-ant-…" },
};
const getProvider = () => (store.get("kiln.provider") in PROVIDERS ? store.get("kiln.provider") : "google");
const getKey = (p = getProvider()) => store.get(PROVIDERS[p].keyStore) || "";
const getGeminiModel = () => store.get("kiln.geminiModel") || DEFAULT_GEMINI_MODEL;

/* ---------- Example project ---------- */
const SAMPLE_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Focus Timer</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0}
.card{text-align:center;padding:40px 48px;border-radius:24px;background:#1e293b;box-shadow:0 30px 60px -30px #000}
h1{margin:0 0 4px;font-size:14px;letter-spacing:.2em;text-transform:uppercase;color:#94a3b8}
.t{font-size:88px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.03em}
.row{display:flex;gap:10px;justify-content:center;margin-top:12px}
button{border:0;border-radius:12px;padding:10px 18px;font-size:15px;font-weight:600;cursor:pointer;background:#334155;color:#e2e8f0}
button.go{background:#f97316;color:#111}
.modes button{background:none;color:#94a3b8;padding:6px 10px}.modes button.on{color:#fff;text-decoration:underline}
</style></head><body>
<div class="card"><h1>Focus Timer</h1>
<div class="modes row"><button class="on" data-m="25">Focus</button><button data-m="5">Short break</button><button data-m="15">Long break</button></div>
<div class="t" id="t">25:00</div>
<div class="row"><button class="go" id="go">Start</button><button id="reset">Reset</button></div></div>
<script>
let total=1500,left=1500,timer=null;const t=document.getElementById('t'),go=document.getElementById('go');
const show=()=>{t.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0')};
go.onclick=()=>{if(timer){clearInterval(timer);timer=null;go.textContent='Start';return}
timer=setInterval(()=>{left=Math.max(0,left-1);show();if(!left){clearInterval(timer);timer=null;go.textContent='Start'}},1000);go.textContent='Pause'};
document.getElementById('reset').onclick=()=>{left=total;show()};
document.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{document.querySelector('.on').classList.remove('on');b.classList.add('on');total=left=b.dataset.m*60;show()});
<\/script></body></html>`;

const SAMPLE = {
  id: "sample", name: "Focus Timer", example: true, updated: Date.parse("2026-12-01T10:00:00Z"),
  versions: [SAMPLE_HTML],
  messages: [
    { role: "user", text: "A pomodoro focus timer with focus, short break and long break modes" },
    { role: "ai", text: "Built a dark, single-card focus timer with three modes, start/pause and reset.", version: 0 },
  ],
  suggestions: ["Add a progress ring around the time", "Play a chime when the timer ends", "Track completed sessions today"],
};

const IDEAS = [
  "A habit tracker with a weekly heatmap and streaks",
  "A recipe scaler that converts cups to grams",
  "A split-the-bill calculator with tip presets",
  "A kanban board with drag and drop",
  "A landing page for a neighborhood bakery",
  "A typing speed test with WPM results",
];

/* ---------- State ---------- */
let projects = loadProjects();
let cur = null;      // open project
let viewIdx = 0;     // version on screen
let ctl = null;      // AbortController for the running request
let busy = false;

function loadProjects() {
  try { const p = JSON.parse(store.get(STORE) || "[]"); if (Array.isArray(p)) return p; } catch {}
  return [];
}
function saveProjects() {
  if (!store.set(STORE, JSON.stringify(projects))) console.warn("Kiln: could not save projects (storage full or blocked)");
}
const allProjects = () => [...projects].sort((a, b) => b.updated - a.updated).concat([SAMPLE]);

function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  return new Date(t).toLocaleDateString();
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* ---------- Home ---------- */
function renderHome() {
  $("crumb").textContent = "";
  $("studioBtns").hidden = true;
  $("home").hidden = false;
  $("studio").hidden = true;
  refreshNotice();

  const ideas = $("ideas");
  ideas.textContent = "";
  for (const i of IDEAS) {
    const b = el("button", "chip", i);
    b.type = "button";
    b.onclick = () => { $("homeInput").value = i; $("homeInput").focus(); };
    ideas.append(b);
  }

  const grid = $("projects");
  grid.textContent = "";
  const list = allProjects();
  $("projCount").textContent = list.length + (list.length === 1 ? " project" : " projects");
  for (const p of list) {
    const c = el("button", "card");
    c.type = "button";
    const th = el("div", "thumb");
    const f = document.createElement("iframe");
    f.setAttribute("sandbox", "");
    f.setAttribute("tabindex", "-1");
    f.setAttribute("aria-hidden", "true");
    f.srcdoc = p.versions[p.versions.length - 1] || "";
    th.append(f);
    const b = el("div", "card-b");
    const n = el("b", null, p.name || "Untitled");
    if (p.example) n.append(el("span", "tag", "Example"));
    const count = p.versions.length + " version" + (p.versions.length === 1 ? "" : "s");
    b.append(n, el("span", null, count + " · " + ago(p.updated)));
    c.append(th, b);
    c.onclick = () => openProject(p);
    grid.append(c);
  }
}

/* ---------- Studio ---------- */
function openProject(p) {
  if (p.example) {
    // Editing the example makes your own copy of it.
    p = structuredClone(p);
    p.id = "p" + Date.now();
    p.example = false;
    p.updated = Date.now();
    projects.push(p);
    saveProjects();
  }
  cur = p;
  viewIdx = p.versions.length - 1;
  $("home").hidden = true;
  $("studio").hidden = false;
  $("studioBtns").hidden = false;
  renderCrumb(); renderMsgs(); renderVersions(); showVersion(viewIdx);
  setPane(window.innerWidth <= 820 && p.versions.length ? "preview" : "chat");
}
function renderCrumb() {
  const c = $("crumb");
  c.textContent = "Projects / ";
  c.append(el("b", null, cur.name || "New app"));
}
function renderMsgs() {
  const m = $("msgs");
  m.textContent = "";
  for (const msg of cur.messages) m.append(msgEl(msg));
  m.scrollTop = m.scrollHeight;
  const s = $("sugg");
  s.textContent = "";
  for (const t of cur.suggestions || []) {
    const b = el("button", "chip", t);
    b.type = "button";
    b.onclick = () => send(t);
    s.append(b);
  }
  s.hidden = busy || !(cur.suggestions || []).length;
}
function msgEl(msg) {
  const w = el("div", "msg " + msg.role);
  w.append(el("div", "who", msg.role === "user" ? "You" : "Kiln"), el("div", "body", msg.text || ""));
  if (msg.role === "ai" && (msg.version != null || msg.state)) {
    const v = el("div", "ver" + (msg.state ? " " + msg.state : ""));
    v.append(el("span", "dot"));
    if (msg.state === "building") {
      v.append(el("span", null, "Writing code… "), el("span", "mono", (msg.lines || 0) + " lines"));
    } else if (msg.state === "failed") {
      v.append(el("span", null, msg.err || "No version was made"));
    } else {
      v.append(el("span", null, "Version " + (msg.version + 1)));
      const b = el("button", null, msg.version === viewIdx ? "Showing" : "View");
      b.type = "button";
      b.disabled = msg.version === viewIdx;
      b.onclick = () => { showVersion(msg.version); renderMsgs(); };
      v.append(b);
    }
    w.append(v);
  }
  return w;
}
function renderVersions() {
  const s = $("verSel");
  s.textContent = "";
  if (!cur.versions.length) { s.append(new Option("—", "")); s.disabled = true; return; }
  s.disabled = false;
  cur.versions.forEach((_, i) => s.append(new Option("v" + (i + 1) + (i === cur.versions.length - 1 ? " (latest)" : ""), i)));
  s.value = viewIdx;
}
function showVersion(i) {
  viewIdx = i;
  const html = cur.versions[i];
  hideError();
  $("preview").srcdoc = html ? withRuntime(html, appIdFor(cur)) :
    `<div style="font:15px system-ui;color:#6b726b;display:flex;height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px">Your app will appear here.</div>`;
  $("code").textContent = html || "";
  $("verSel").value = i;
  renderPublish();
}

/* Each project has its own id for Kiln Cloud data, shared by the preview and the published app. */
function appIdFor(p) {
  if (!p.appId) { p.appId = randomId(16); saveProjects(); }
  return p.appId;
}

/* ---------- Runtime errors from the preview ---------- */
let lastError = "";
function hideError() { lastError = ""; $("errBar").hidden = true; }
window.addEventListener("message", (e) => {
  if (e.source !== $("preview").contentWindow || e.data?.kiln !== "error" || busy || !cur) return;
  if (lastError) return; // keep the first error; later ones are usually caused by it
  lastError = String(e.data.message || "Unknown error").slice(0, 600);
  $("errText").textContent = lastError;
  $("errText").title = lastError;
  $("errBar").hidden = false;
});
$("fixBtn").onclick = () => {
  const err = lastError;
  hideError();
  if (err) send(`The preview shows this JavaScript error: "${err}". Find the cause and fix it without changing anything else.`);
};
$("errClose").onclick = hideError;
function setPane(p) {
  $("studio").dataset.pane = p;
  $("mChat").setAttribute("aria-pressed", p === "chat");
  $("mPrev").setAttribute("aria-pressed", p === "preview");
}
function setBusy(b) {
  busy = b;
  $("sendBtn").disabled = b;
  $("homeGo").disabled = b;
  $("stopBtn").hidden = !b;
  $("overlay").hidden = !b;
  $("pubBtn").disabled = b;
  if (b) hideError();
  $("sugg").hidden = b || !(cur && (cur.suggestions || []).length);
}

/* ---------- Generation ---------- */
const RULES = `You are Kiln, an expert front-end engineer who builds small, polished, working web apps from a description.

Output rules (follow exactly):
1. First line: "TITLE: " followed by a 2-4 word name for the app.
2. Then 1-3 plain sentences telling the user what you built or changed. No markdown headings, no bullet lists.
3. Then the COMPLETE app as ONE self-contained HTML document inside a single \`\`\`html code fence. Always return the full file, never a diff or partial snippet.
4. After the fence, one final line: "NEXT: " followed by three short follow-up ideas separated by " | ".

App constraints:
- One file: CSS in <style>, JS in <script>. No build step and no npm imports. Tailwind via <script src="https://cdn.tailwindcss.com"></script> and libraries from cdnjs or jsDelivr (pinned versions) are fine.
- It runs in a sandboxed iframe with no same-origin access: localStorage may throw, so wrap any use in try/catch. Do not depend on external APIs or images that need keys; draw visuals with CSS, inline SVG or canvas.
- Make it genuinely functional with realistic sample content, responsive down to 375px wide, with a considered visual design (clear typography, generous spacing, a coherent palette). Avoid generic purple gradients.` +
(cloudReady ? `

Cloud data (Kiln Cloud):
- The page already has window.kiln.db, a key-value store shared by everyone who opens the app, on every device. Do not define it yourself. Methods, all async: get(key) resolves to the value or null; set(key, value) stores any JSON value; list(prefix) resolves to [{key, value}] sorted by key (max 1000); remove(key).
- Use it only when the app needs data shared between people or devices (guestbooks, leaderboards, polls, shared lists, sign-ups) or when the user asks to save data online. For personal data, use localStorage in try/catch.
- Give each record its own key with a prefix (for example "entry:" + Date.now() + random suffix) instead of rewriting one big array, so people adding at the same time don't overwrite each other. Values are public; never store passwords or private details.
- Calls can fail or be slow: show a loading state, catch errors and show a friendly message, and refresh with list() after writes.` : "");

function buildMessages(userText) {
  // History is the earlier requests and Kiln's summaries, not the old code.
  let hist = cur.messages
    .filter((m) => m.text && m.state !== "building")
    .slice(-10)
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
  while (hist.length && hist[0].role !== "user") hist.shift();

  const base = cur.versions[viewIdx];
  const last = base
    ? `Current app code (version ${viewIdx + 1}):\n\`\`\`html\n${base}\n\`\`\`\n\nRequested change: ${userText}\n\nReturn the full updated file following the output rules.`
    : `Build this app: ${userText}`;

  // Merge consecutive turns with the same role so the conversation alternates.
  const out = [];
  for (const t of [...hist, { role: "user", content: last }]) {
    const prev = out[out.length - 1];
    if (prev && prev.role === t.role) prev.content += "\n\n" + t.content;
    else out.push({ ...t });
  }
  return out;
}

function parse(text) {
  const out = { title: null, summary: "", html: null, partialHtml: null, next: [] };
  const tm = text.match(/^\s*TITLE:\s*(.+)$/m);
  if (tm) out.title = tm[1].trim().slice(0, 60);
  const open = text.search(/```html/i);
  out.summary = (open >= 0 ? text.slice(0, open) : text).replace(/^\s*TITLE:.*$/m, "").trim();
  if (open >= 0) {
    const startCode = text.indexOf("\n", open) + 1;
    const close = text.indexOf("```", startCode);
    if (close >= 0) {
      out.html = text.slice(startCode, close).trim();
      const after = text.slice(close + 3);
      const nm = after.match(/NEXT:\s*(.+)/);
      if (nm) out.next = nm[1].split("|").map((s) => s.trim()).filter(Boolean).slice(0, 3);
      const extra = after.replace(/NEXT:[\s\S]*$/, "").trim();
      if (extra && !out.summary) out.summary = extra;
    } else {
      out.partialHtml = text.slice(startCode);
    }
  }
  return out;
}

/* Each provider streams the answer through onDelta (and onReset if it has to
   start the answer over) and resolves with { text, stop }, where stop is
   "done", "max_tokens" or "refused". Errors are thrown as UserFacingError. */
class UserFacingError extends Error {}

async function runClaude({ apiKey, messages, signal, onDelta, onReset }) {
  const { default: Anthropic } = await import(ANTHROPIC_SDK);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  try {
    const stream = client.beta.messages.stream({
      model: CLAUDE_MODEL,
      max_tokens: 64000,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: RULES, cache_control: { type: "ephemeral" } }],
      messages,
    }, { signal });
    stream.on("streamEvent", (event) => {
      if (event.type === "content_block_start" && event.content_block.type === "fallback") onReset();
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") onDelta(event.delta.text);
    });
    const message = await stream.finalMessage();
    // If a fallback model took over mid-answer, keep only what came after the last switch point.
    let text = "";
    for (const block of message.content) {
      if (block.type === "fallback") text = "";
      else if (block.type === "text") text += block.text;
    }
    const stop = message.stop_reason === "refusal" ? "refused" : message.stop_reason === "max_tokens" ? "max_tokens" : "done";
    return { text, stop };
  } catch (e) {
    if (e instanceof Anthropic.APIUserAbortError) throw new UserFacingError("Stopped.");
    if (e instanceof Anthropic.AuthenticationError) throw new UserFacingError("Your Anthropic API key was rejected. Check it under API key.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new UserFacingError("This API key doesn't have access to Claude Opus 5.5.");
    if (e instanceof Anthropic.RateLimitError) throw new UserFacingError("Rate limit reached. Wait a moment and try again.");
    if (e instanceof Anthropic.BadRequestError) throw new UserFacingError("The request was rejected: " + (e.error?.error?.message || e.message));
    if (e instanceof Anthropic.APIConnectionError) throw new UserFacingError("Couldn't reach Anthropic. Check your connection and try again.");
    if (e instanceof Anthropic.APIError) throw new UserFacingError(`Claude returned an error (${e.status ?? "network"}). Try again.`);
    throw e;
  }
}

// Waits ms, or rejects early if the user presses Stop.
const wait = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(t); reject(Object.assign(new Error("aborted"), { name: "AbortError" })); }, { once: true });
});

// Google returns 500/503 when a model is overloaded; these usually clear within seconds.
const GEMINI_RETRY_DELAYS = [2000, 5000, 10000, 20000];

async function runGemini({ apiKey, messages, signal, onDelta, onReset, onStatus }) {
  const { GoogleGenAI, ApiError } = await import(GOOGLE_SDK);
  const ai = new GoogleGenAI({ apiKey });
  const model = getGeminiModel();
  const contents = messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  let text = "";
  let finish = null;
  try {
    for (let attempt = 0; ; attempt++) {
      text = "";
      finish = null;
      try {
        const response = await ai.models.generateContentStream({
          model,
          contents,
          config: { systemInstruction: RULES, abortSignal: signal },
        });
        for await (const chunk of response) {
          const t = chunk.text;
          if (t) { text += t; onDelta(t); }
          finish = chunk.candidates?.[0]?.finishReason || finish;
          if (chunk.promptFeedback?.blockReason) finish = "SAFETY";
        }
        break;
      } catch (e) {
        const busyError = e instanceof ApiError && [500, 502, 503, 504].includes(e.status);
        if (!busyError || signal.aborted || attempt >= GEMINI_RETRY_DELAYS.length) throw e;
        if (text) onReset(); // start the answer over cleanly
        const secs = GEMINI_RETRY_DELAYS[attempt] / 1000;
        onStatus(`Gemini is busy. Retrying in ${secs}s (try ${attempt + 2} of ${GEMINI_RETRY_DELAYS.length + 1})…`);
        await wait(GEMINI_RETRY_DELAYS[attempt], signal);
        onStatus(null);
      }
    }
  } catch (e) {
    if (signal.aborted || e?.name === "AbortError") throw new UserFacingError("Stopped.");
    if (e instanceof ApiError) {
      if ([500, 502, 503, 504].includes(e.status)) {
        throw new UserFacingError(`Gemini's servers are overloaded right now (${e.status}), even after ${GEMINI_RETRY_DELAYS.length} retries. Wait a minute and try again, or switch to another model under API key.`);
      }
      const msg = String(e.message || "");
      if (e.status === 400 && /api key/i.test(msg)) throw new UserFacingError("Your Google API key was rejected. Check it under API key.");
      if (e.status === 403) throw new UserFacingError("This Google API key isn't allowed to use the Gemini API. Make sure it comes from Google AI Studio.");
      if (e.status === 404) throw new UserFacingError(`The model "${model}" wasn't found. Pick another model under API key.`);
      if (e.status === 429) throw new UserFacingError("Google's rate limit or free quota was reached. Wait a minute, or pick a lighter model under API key.");
      throw new UserFacingError(`Gemini returned an error (${e.status}). Try again.`);
    }
    if (e instanceof TypeError) throw new UserFacingError("Couldn't reach Google. Check your connection and try again.");
    throw e;
  }
  const stop = finish === "MAX_TOKENS" ? "max_tokens"
    : ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(finish) ? "refused" : "done";
  return { text, stop };
}

async function send(text) {
  text = (text || "").trim();
  if (!text || busy || !cur) return;
  const apiKey = getKey();
  if (!apiKey) { openKeyDialog(); return; }

  $("chatInput").value = "";
  const messages = buildMessages(text);
  cur.messages.push({ role: "user", text });
  const ai = { role: "ai", text: "Thinking…", state: "building", lines: 0 };
  cur.messages.push(ai);
  cur.suggestions = [];
  setBusy(true);
  $("overlayText").textContent = cur.versions.length ? "Applying changes…" : "Building your app…";
  renderMsgs();

  ctl = new AbortController();
  let streamed = "";
  let lastRender = 0;
  try {
    const run = getProvider() === "anthropic" ? runClaude : runGemini;
    const result = await run({
      apiKey, messages, signal: ctl.signal,
      onReset: () => { streamed = ""; },
      onStatus: (msg) => {
        const base = cur.versions.length ? "Applying changes…" : "Building your app…";
        $("overlayText").textContent = msg || base;
        ai.text = msg || "Thinking…";
        renderMsgs();
      },
      onDelta: (delta) => {
      streamed += delta;
      const now = performance.now();
      if (now - lastRender < 120) return;
      lastRender = now;
      const p = parse(streamed);
      ai.text = p.summary || "Working on it…";
      const code = p.html || p.partialHtml || "";
      ai.lines = code ? code.split("\n").length : 0;
      if (p.title && !cur.versions.length) { cur.name = p.title; renderCrumb(); }
      renderMsgs();
      if (!$("code").hidden) { $("code").textContent = code; $("code").scrollTop = $("code").scrollHeight; }
      },
    });

    if (result.stop === "refused") throw new UserFacingError("The AI declined this request. Try describing it differently.");
    const p = parse(result.text);
    if (!p.html) {
      throw new UserFacingError(result.stop === "max_tokens"
        ? "The answer was cut short before the code finished. Try a smaller change."
        : "No app code came back. Try rephrasing.");
    }
    if (p.title && !cur.versions.length) cur.name = p.title;
    cur.versions.push(p.html);
    Object.assign(ai, { text: p.summary || "Done.", state: null, version: cur.versions.length - 1 });
    delete ai.lines;
    cur.suggestions = p.next;
    viewIdx = cur.versions.length - 1;
  } catch (e) {
    if (!(e instanceof UserFacingError)) console.error(e);
    const copy = e instanceof UserFacingError ? e.message
      : /Failed to fetch|import/i.test(String(e?.message)) ? "Couldn't load the AI library. Check your connection and try again."
      : "Something went wrong. Try again.";
    const partial = parse(streamed).summary;
    Object.assign(ai, { text: partial || "I couldn't finish that one.", state: "failed", err: copy });
    delete ai.lines;
  } finally {
    ctl = null;
    cur.updated = Date.now();
    saveProjects();
    setBusy(false);
    renderCrumb(); renderVersions(); showVersion(viewIdx); renderMsgs();
    if (window.innerWidth <= 820 && ai.version != null) setPane("preview");
  }
}

function startNew(text) {
  text = (text || "").trim();
  if (!text) return;
  if (!getKey()) { openKeyDialog(); return; }
  const p = { id: "p" + Date.now(), name: "New app", updated: Date.now(), versions: [], messages: [], suggestions: [] };
  projects.push(p);
  saveProjects();
  openProject(p);
  $("homeInput").value = "";
  send(text);
}

/* ---------- API key dialog ---------- */
let dlgProvider = getProvider();

function syncKeyDialog() {
  const p = PROVIDERS[dlgProvider];
  $("provSel").value = dlgProvider;
  $("keyInput").value = getKey(dlgProvider);
  $("keyInput").placeholder = p.placeholder;
  $("googleHelp").hidden = dlgProvider !== "google";
  $("anthropicHelp").hidden = dlgProvider !== "anthropic";
  $("modelRow").hidden = dlgProvider !== "google";
  $("modelSel").value = getGeminiModel();
}
function openKeyDialog() {
  dlgProvider = getProvider();
  syncKeyDialog();
  $("keyDlg").showModal();
  $("keyInput").focus();
}
function refreshNotice() {
  $("keyNotice").hidden = !!getKey();
  $("providerName").textContent = PROVIDERS[getProvider()].label;
}

// Fill the model list from Google, keeping only models that can generate text.
async function loadGeminiModels() {
  const key = $("keyInput").value.trim();
  const status = $("modelStatus");
  if (!key) { status.textContent = "Enter your key first."; return; }
  status.textContent = "Loading models…";
  try {
    const { GoogleGenAI } = await import(GOOGLE_SDK);
    const ai = new GoogleGenAI({ apiKey: key });
    const names = [];
    for await (const m of await ai.models.list()) {
      if (m.name?.includes("gemini") && (m.supportedActions || []).includes("generateContent")) names.push(m.name.replace(/^models\//, ""));
    }
    const keep = $("modelSel").value;
    $("modelList").textContent = "";
    for (const n of names.sort().reverse()) $("modelList").append(new Option(n, n));
    $("modelSel").value = keep;
    status.textContent = names.length + " models available. Type to filter.";
  } catch (e) {
    status.textContent = "Couldn't load models. Check the key.";
  }
}

$("provSel").onchange = (e) => {
  dlgProvider = e.target.value;
  syncKeyDialog();
};
$("modelLoad").onclick = loadGeminiModels;
$("keyForm").addEventListener("submit", (e) => {
  if (e.submitter?.value !== "save") return;
  const v = $("keyInput").value.trim();
  const ks = PROVIDERS[dlgProvider].keyStore;
  if (v) store.set(ks, v); else store.del(ks);
  store.set("kiln.provider", dlgProvider);
  if (dlgProvider === "google") store.set("kiln.geminiModel", $("modelSel").value.trim() || DEFAULT_GEMINI_MODEL);
  refreshNotice();
});
$("keyClear").onclick = () => {
  store.del(PROVIDERS[dlgProvider].keyStore);
  $("keyInput").value = "";
  refreshNotice();
  $("keyDlg").close();
};
$("keyBtn").onclick = openKeyDialog;
$("keyNoticeBtn").onclick = openKeyDialog;

/* ---------- Wiring ---------- */
function enterSubmit(ta, fn) {
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); fn(); }
  });
}
$("homeForm").addEventListener("submit", (e) => { e.preventDefault(); startNew($("homeInput").value); });
enterSubmit($("homeInput"), () => startNew($("homeInput").value));
$("chatForm").addEventListener("submit", (e) => { e.preventDefault(); send($("chatInput").value); });
enterSubmit($("chatInput"), () => send($("chatInput").value));
$("stopBtn").onclick = () => ctl?.abort();
$("goHome").onclick = () => { ctl?.abort(); cur = null; renderHome(); };
$("mChat").onclick = () => setPane("chat");
$("mPrev").onclick = () => setPane("preview");
$("tPrev").onclick = () => {
  $("tPrev").setAttribute("aria-pressed", "true"); $("tCode").setAttribute("aria-pressed", "false");
  $("stage").hidden = false; $("code").hidden = true;
};
$("tCode").onclick = () => {
  $("tCode").setAttribute("aria-pressed", "true"); $("tPrev").setAttribute("aria-pressed", "false");
  $("stage").hidden = true; $("code").hidden = false;
};
document.querySelectorAll("button[data-w]").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll("button[data-w]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    $("frame").dataset.w = b.dataset.w;
  };
});
$("verSel").onchange = (e) => { if (e.target.value !== "") { showVersion(+e.target.value); renderMsgs(); } };
$("reloadBtn").onclick = () => showVersion(viewIdx);
$("copyBtn").onclick = async () => {
  const html = cur?.versions[viewIdx];
  if (!html) return;
  const label = $("copyBtn").lastChild;
  try { await navigator.clipboard.writeText(html); label.textContent = "Copied"; }
  catch {
    $("tCode").click();
    const r = document.createRange(); r.selectNodeContents($("code"));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    label.textContent = "Selected";
  }
  setTimeout(() => { label.textContent = "Copy code"; }, 1600);
};
$("dlBtn").onclick = () => {
  const html = cur?.versions[viewIdx];
  if (!html) return;
  const name = (cur.name || "app").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
  const url = URL.createObjectURL(new Blob([withRuntime(html, appIdFor(cur))], { type: "text/html" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name + ".html" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* ---------- Publish ---------- */
const pubUrl = (p) => new URL("app.html?id=" + p.pub.id, location.href).href;
function renderPublish() {
  if (!cur) return;
  const live = Boolean(cur.pub?.published);
  $("pubBtn").dataset.live = live;
  $("pubLabel").textContent = live ? "Published" : "Publish";
  $("pubBtn").title = live ? "Published as version " + cur.pub.version : "Give this app a public link";
}
function syncPubDialog(status = "") {
  const live = Boolean(cur.pub?.published);
  const hasVersion = cur.versions[viewIdx] != null;
  $("pubTitle").textContent = live ? "Your app is live" : "Publish this app";
  $("pubIntro").hidden = live;
  $("pubLive").hidden = !live;
  $("pubRemove").hidden = !live;
  if (live) {
    $("pubUrl").value = pubUrl(cur);
    $("pubOpen").href = pubUrl(cur);
    $("pubMeta").textContent = "Showing version " + cur.pub.version + " · updated " + ago(cur.pub.at);
  }
  const same = live && cur.pub.version === viewIdx + 1;
  $("pubGo").textContent = live ? (same ? "Up to date" : "Update to v" + (viewIdx + 1)) : "Publish v" + (viewIdx + 1);
  $("pubGo").disabled = !cloudReady || !hasVersion || same;
  $("pubStatus").textContent = status ||
    (!cloudReady ? "Publishing needs Kiln Cloud. Add your Supabase project to config.js (see the README)."
      : !hasVersion ? "Build a version first." : "");
}
$("pubBtn").onclick = () => {
  if (!cur) return;
  syncPubDialog();
  $("pubDlg").showModal();
};
$("pubGo").onclick = async () => {
  const html = cur.versions[viewIdx];
  if (!html || !cloudReady) return;
  const p = cur;
  p.pub ||= { id: randomId(10), secret: randomId(32) };
  $("pubGo").disabled = true;
  $("pubStatus").textContent = "Publishing…";
  try {
    await rpc("kiln_publish_app", { p_id: p.pub.id, p_secret: p.pub.secret, p_app_id: appIdFor(p), p_title: p.name || "Kiln app", p_html: html });
    Object.assign(p.pub, { published: true, version: viewIdx + 1, at: Date.now() });
    saveProjects();
    renderPublish();
    syncPubDialog("Published. Anyone with the link can open it.");
  } catch (e) {
    console.error(e);
    syncPubDialog(e.status === 403 || /not allowed/.test(e.message) ? "This link belongs to another copy of the project, so it can't be updated from here."
      : /Failed to fetch/.test(e.message) ? "Couldn't reach Kiln Cloud. Check your connection and try again."
      : "Publishing failed: " + e.message);
  }
};
$("pubCopy").onclick = async () => {
  try { await navigator.clipboard.writeText($("pubUrl").value); $("pubCopy").textContent = "Copied"; }
  catch { $("pubUrl").select(); $("pubCopy").textContent = "Selected"; }
  setTimeout(() => { $("pubCopy").textContent = "Copy"; }, 1600);
};
$("pubRemove").onclick = async () => {
  if (!confirm("Unpublish this app? The link will stop working for everyone. Its saved data is kept.")) return;
  $("pubStatus").textContent = "Unpublishing…";
  try {
    await rpc("kiln_unpublish_app", { p_id: cur.pub.id, p_secret: cur.pub.secret });
    cur.pub.published = false;
    saveProjects();
    renderPublish();
    syncPubDialog("Unpublished. Publishing again brings back the same link.");
  } catch (e) {
    syncPubDialog("Couldn't unpublish: " + e.message);
  }
};

renderHome();
setBusy(false);
