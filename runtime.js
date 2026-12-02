import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

export const cloudReady = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Calls one of the public functions in supabase/schema.sql.
export async function rpc(fn, body) {
  if (!cloudReady) throw new Error("Kiln Cloud is not set up");
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) {
    let msg = "";
    try { msg = JSON.parse(text).message || ""; } catch {}
    throw Object.assign(new Error(msg || "Kiln Cloud error " + r.status), { status: r.status });
  }
  return text ? JSON.parse(text) : null;
}

export const randomId = (n = 12) => {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => a[b % 36]).join("");
};

// Code placed at the top of every generated app: window.kiln.db for shared
// data, and error reports to the page that embeds it (Kiln's preview).
function runtimeSource(appId) {
  const cfg = JSON.stringify({ u: SUPABASE_URL, k: SUPABASE_KEY, a: appId });
  return `(function(){var C=${cfg};
function rpc(f,b){if(!C.u)return Promise.reject(new Error("Kiln Cloud is not set up"));
return fetch(C.u+"/rest/v1/rpc/"+f,{method:"POST",headers:{apikey:C.k,"Content-Type":"application/json"},body:JSON.stringify(b)})
.then(function(r){return r.text().then(function(t){if(!r.ok)throw new Error("Kiln Cloud error "+r.status);return t?JSON.parse(t):null})})}
window.kiln={appId:C.a,db:{
get:function(k){return rpc("kiln_kv_get",{p_app:C.a,p_key:String(k)})},
set:function(k,v){return rpc("kiln_kv_set",{p_app:C.a,p_key:String(k),p_value:v===undefined?null:v})},
list:function(p){return rpc("kiln_kv_list",{p_app:C.a,p_prefix:p?String(p):""}).then(function(r){return r||[]})},
remove:function(k){return rpc("kiln_kv_delete",{p_app:C.a,p_key:String(k)})}}};
function report(m){try{if(parent!==window)parent.postMessage({kiln:"error",message:String(m).slice(0,600)},"*")}catch(e){}}
addEventListener("error",function(e){if(e.message)report(e.message+(e.lineno?" (line "+e.lineno+")":""))});
addEventListener("unhandledrejection",function(e){var r=e.reason;report("Unhandled promise rejection: "+(r&&r.message||r))});
})();`;
}

export function withRuntime(html, appId) {
  const tag = `<script>${runtimeSource(appId)}</script>`;
  const m = html.match(/<head[^>]*>/i);
  if (m) return html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length);
  return tag + html;
}
