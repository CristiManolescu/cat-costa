// Small helpers shared by every screen.
// ---------- utilities ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// price as a shelf label: big lei, raised bani, small "lei"
const tagP = v => { const [a, b] = (Math.round(v*100)/100).toFixed(2).split("."); return `<span class="pr">${Number(a).toLocaleString("ro-RO")}<sup>,${b}</sup><small>lei</small></span>`; };
const lei = v => (Math.round(v*100)/100).toLocaleString("ro-RO",{minimumFractionDigits:2,maximumFractionDigits:2}) + " lei";
// "12,50", "12.50" and "1.234,50" (dots are thousands separators when there is a comma)
const parseLei = t => { let s = String(t).replace(/\s|lei/gi,""); if (s.includes(",")) s = s.replace(/\./g,"").replace(",", "."); const v = /^(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN; return isFinite(v) && v > 0 && v < 100000 ? Math.round(v*100)/100 : null; };
const rid = n => Array.from({length:n}, () => "ABCDEFGHJKLMNPRSTUVWXYZ"[Math.floor(Math.random()*23)]).join("");
const store = { get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } }, set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} } };
const shuffle = a => { a = a.slice(); for (let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; };
const basePts = (g,p) => Math.max(0, Math.round(100*(1 - Math.abs(g-p)/p)));
// The product catalog (with prices) is loaded only when this device hosts a game.
const scripts = {};
function loadScript(src){
  return scripts[src] || (scripts[src] = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = res;
    s.onerror = () => { delete scripts[src]; s.remove(); rej(new Error(src)); };
    document.head.appendChild(s);
  }));
}
const loadCatalog = () => loadScript("data/products.js");
