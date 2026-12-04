{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d){ try{ const v = JSON.parse(localStorage.getItem('pc_'+k)); return v ?? d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('pc_'+k, JSON.stringify(v)); }catch(e){} }
};

/* ---------- 資料準備 ---------- */
const SYMS = Object.keys(PH).sort((a,b) => b.length - a.length);
function tok(ipa){
  ipa = ipa.replace(/[ˈˌː.]/g,'').replace(/ɡ/g,'g');
  const out = []; let i = 0;
  while(i < ipa.length){ const m = SYMS.find(s => ipa.startsWith(s, i)); if(m){ out.push(m); i += m.length; } else i++; }
  return out;
}
const WORDS = [];
{ const seen = new Map();
  WORD_DATA.forEach(([w,ipa,zh,cat]) => { const k = w.toLowerCase();
    if(seen.has(k)){ const x = seen.get(k); if(!x.cats.includes(cat)) x.cats.push(cat); return; }
    const x = {w, ipa, zh, cat, cats:[cat], ph: tok(ipa)}; seen.set(k, x); WORDS.push(x); }); }
const DICT = new Map(WORDS.map(x => [x.w.toLowerCase(), x]));
const HARD = new Set(['θ','ð','v','r','l','æ','ɪ','ʊ','ŋ','z','ʃ','ɝ','ɚ','oʊ','eɪ','ʒ']);
const CATS = ['全部','需要複習','國中必背','大考第1級','大考第2級','大考第3級','大考第4級','大考第5級','大考第6級','基本字','日常','人物','身體','動物','顏色','家居','衣物','食物','數字時間','天氣自然','交通','旅遊','情緒','動作','形容詞','工作學習','對比'];

/* ---------- 工具 ---------- */
function lev(a, b){
  const m = a.length, n = b.length; let prev = Array.from({length:n+1}, (_, j) => j);
  for(let i = 1; i <= m; i++){ const cur = [i];
    for(let j = 1; j <= n; j++) cur[j] = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1));
    prev = cur; }
  return prev[n];
}
function align(a, b){
  const n = a.length, m = b.length, D = [];
  for(let i = 0; i <= n; i++){ D.push(new Array(m+1).fill(0)); D[i][0] = i; }
  for(let j = 0; j <= m; j++) D[0][j] = j;
  for(let i = 1; i <= n; i++) for(let j = 1; j <= m; j++)
    D[i][j] = Math.min(D[i-1][j]+1, D[i][j-1]+1, D[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  const ops = []; let i = n, j = m;
  while(i > 0 || j > 0){
    if(i > 0 && j > 0 && D[i][j] === D[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1)){
      ops.unshift({t: a[i-1] === b[j-1] ? 'ok' : 'sub', a: a[i-1], b: b[j-1], i: i-1}); i--; j--;
    } else if(i > 0 && D[i][j] === D[i-1][j] + 1){ ops.unshift({t:'del', a: a[i-1], i: i-1}); i--; }
    else { ops.unshift({t:'ins', b: b[j-1], i: i}); j--; }
  }
  return {dist: D[n][m], ops};
}
const norm = s => s.toLowerCase().replace(/[^a-z0-9' -]/g,' ').split(/[\s-]+/).map(t => t.replace(/^'+|'+$/g,'')).filter(Boolean);
const isMatch = (t, w) => t === w || t === w + 's' || t === w + 'es' || (HOMO[w] || []).includes(t);
function toast(msg){
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

/* ---------- 朗讀 ---------- */
let voice = null;
function pickVoice(){
  if(!('speechSynthesis' in window)) return;
  const all = speechSynthesis.getVoices(), us = all.filter(v => /^en[-_]US/i.test(v.lang));
  voice = us.find(v => /Google US English|Samantha|Aria|Jenny|Ava|Allison/i.test(v.name)) || us[0] || all.find(v => /^en/i.test(v.lang)) || null;
}
if('speechSynthesis' in window){ pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function say(text, rate){
  if(!('speechSynthesis' in window)){ toast('這個瀏覽器不支援朗讀'); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; if(voice) u.voice = voice; u.rate = rate || 0.9;
  speechSynthesis.speak(u);
}

/* ---------- 語音辨識 ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let activeRec = null;
function listen(done){
  if(!SR){ done({err:'unsupported'}); return null; }
  if('speechSynthesis' in window) speechSynthesis.cancel();
  if(activeRec){ try{ activeRec.abort(); }catch(e){} }
  const r = new SR(); r.lang = 'en-US'; r.maxAlternatives = 10; r.interimResults = false; r.continuous = false;
  let fin = false; const end = x => { if(!fin){ fin = true; activeRec = null; done(x); } };
  r.onresult = e => { const res = e.results[0], alts = [];
    for(let i = 0; i < res.length; i++) alts.push({t: res[i].transcript, c: res[i].confidence});
    end({alts}); };
  r.onerror = e => end({err: e.error});
  r.onend = () => end({err:'no-speech'});
  try{ r.start(); activeRec = r; }catch(e){ end({err:'start'}); }
  return r;
}
const ERRMSG = {
  'unsupported':'這個瀏覽器不支援語音辨識。請用 Android 的 Chrome 或 iPhone 的 Safari 開啟。',
  'not-allowed':'麥克風權限被拒絕了。請到瀏覽器設定允許這個網站使用麥克風。',
  'service-not-allowed':'麥克風或語音辨識服務未啟用。iPhone 請到「設定 > Safari > 麥克風」及「設定 > 螢幕使用時間」確認沒有被限制。',
  'no-speech':'沒有聽到聲音，請靠近手機、按下按鈕後再大聲清楚地唸一次。',
  'audio-capture':'找不到麥克風。',
  'network':'語音辨識需要網路連線，請確認網路後再試。',
  'aborted':'已取消。',
  'start':'無法啟動錄音，請再按一次。'
};

/* ---------- 評分 ---------- */
function evaluate(target, alts){
  const w = target.w.toLowerCase();
  let rank = -1, conf = 0;
  alts.forEach((a, k) => { if(rank < 0 && norm(a.t).some(t => isMatch(t, w))){ rank = k; conf = a.c; } });
  const toks = norm(alts[0] ? alts[0].t : '');
  let heard = '';
  if(toks.length){
    heard = toks.reduce((b, t) => lev(t, w) < lev(b, w) ? t : b, toks[0]);
    const joined = toks.join(''); if(lev(joined, w) < lev(heard, w)) heard = joined;
  }
  const hEntry = rank === 0 ? null : DICT.get(heard) || null;
  let ops = null, sim = 0, score;
  if(hEntry){ const al = align(target.ph, hEntry.ph); ops = al.ops; sim = 1 - al.dist / Math.max(target.ph.length, hEntry.ph.length); }
  else if(heard) sim = 1 - lev(heard, w) / Math.max(heard.length, w.length, 1);
  if(rank === 0){
    const c = conf > 0 && conf < 1 ? conf : (conf >= 1 ? 0.97 : 0.9);
    score = Math.round(72 + 28 * c);
  } else if(rank > 0) score = Math.max(58, 76 - 5 * rank);
  else score = heard ? Math.round(15 + 48 * Math.max(0, sim)) : 0;
  return {score, rank, heard, hEntry, ops, top: alts[0] ? alts[0].t : '', alts};
}
function guessIssues(target, heard){
  const T = target.w.toLowerCase(), H = heard, ph = target.ph, out = new Set();
  if(/th/.test(T) && !/th/.test(H)) out.add(ph.includes('ð') ? 'ð' : 'θ');
  if(/v/.test(T) && !/v/.test(H)) out.add('v');
  if(/r/.test(T) && !/r/.test(H) && /l/.test(H)) out.add('r');
  if(/l/.test(T) && !/l/.test(H) && /r/.test(H)) out.add('l');
  if(/ng/.test(T) && !/ng/.test(H)) out.add('ŋ');
  if(/z/.test(T) && !/z/.test(H) && /s/.test(H)) out.add('z');
  if(/sh/.test(T) && !/sh/.test(H)) out.add('ʃ');
  return [...out].filter(s => ph.includes(s));
}
const chip = s => `<button class="chip" data-ph="${esc(s)}">${esc(s)}</button>`;
function feedback(target, ev){
  const items = [], errs = new Set();
  if(ev.ops){
    ev.ops.forEach(o => {
      if(o.t === 'sub'){ errs.add(o.a);
        const k = CONF[o.a + '>' + o.b];
        items.push(`${chip(o.a)} 聽起來像 ${chip(o.b)}。${esc(k || (PH[o.a] ? PH[o.a].tip : ''))}`);
      } else if(o.t === 'del'){ errs.add(o.a);
        const last = o.i === target.ph.length - 1;
        items.push(`${chip(o.a)} 沒有被聽到。${last ? '字尾的子音要唸出來，但不要多加「ㄜ」。' : ''}${esc(PH[o.a] ? PH[o.a].tip : '')}`);
      } else if(o.t === 'ins'){
        items.push(o.b === 'ə' ? `多出了一個 ${chip('ə')} 音：字尾子音後面不要加「ㄜ」。` : `多出了 ${chip(o.b)} 的音，對照慢速發音再聽一次。`);
      }
    });
  } else if(ev.rank !== 0 && ev.heard){
    guessIssues(target, ev.heard).forEach(s => { errs.add(s); items.push(`檢查 ${chip(s)}：${esc(PH[s].tip)}`); });
    const fin = PH[target.ph[target.ph.length-1]].g;
    if(!['v','d','r'].includes(fin) && (T0 => T0.startsWith(ev.heard) || lev(ev.heard, T0.slice(0,-1)) <= lev(ev.heard, T0))(target.w.toLowerCase()) && ev.heard !== target.w.toLowerCase()){
      const lastP = target.ph[target.ph.length-1]; errs.add(lastP);
      items.push(`結尾的 ${chip(lastP)} 好像被吞掉了，字尾音要確實唸完。`);
    }
    if(!items.length) items.push('先按「慢速」聽一次，一個音一個音對照上面的音標，特別注意黃色底線的重點音。');
  }
  const syl = target.ph.filter(p => PH[p].g === 'v' || PH[p].g === 'd' || PH[p].g === 'r').length;
  if(ev.score < 85 && syl > 1 && target.ipa.includes('ˈ'))
    items.push(`注意重音：標 ˈ 的音節（${esc(target.ipa)}）要唸得較長、較大聲、音調較高，其他音節輕輕帶過。`);
  if(ev.rank === 0 && ev.score < 92){
    const hard = [...new Set(target.ph.filter(p => HARD.has(p)))].slice(0, 2);
    hard.forEach(s => items.push(`想更標準：${chip(s)} ${esc(PH[s].tip)}`));
  }
  return {items, errs};
}

/* ---------- 紀錄 ---------- */
const stats = store.get('stats', {words:{}, ph:{}, hist:[]});
function record(target, score, errs){
  const ws = stats.words[target.w] || (stats.words[target.w] = {n:0, best:0, last:0});
  ws.n++; ws.last = score; ws.best = Math.max(ws.best, score);
  new Set(target.ph).forEach(p => { const s = stats.ph[p] || (stats.ph[p] = {n:0, err:0}); s.n++; if(errs.has(p)) s.err++; });
  stats.hist.unshift({w: target.w, s: score, t: Date.now()}); stats.hist.length = Math.min(stats.hist.length, 200);
  store.set('stats', stats);
}

/* ---------- 練習頁 ---------- */
const st = {cat: store.get('cat','全部'), ph: null, q: '', idx: store.get('idx', 0)};
let list = [];
function buildList(){
  const q = st.q.trim().toLowerCase();
  list = WORDS.filter(x => {
    if(q) return x.w.toLowerCase().includes(q) || x.zh.includes(q);
    if(st.ph) return x.ph.includes(st.ph);
    if(st.cat === '需要複習'){ const s = stats.words[x.w]; return s && s.best < 75; }
    return st.cat === '全部' || x.cats.includes(st.cat);
  });
  if(st.idx >= list.length) st.idx = 0;
}
function renderWord(){
  const pf = $('#phFilter');
  if(st.ph){ pf.hidden = false; pf.innerHTML = `<span>含 <b style="font-family:var(--ipa)">/${esc(st.ph)}/</b> 的單字（${list.length}）</span><button class="ghost" id="clearPh">清除</button>`; }
  else pf.hidden = true;
  $('#result').hidden = true;
  if(!list.length){
    $('#word').textContent = '沒有單字'; $('#ipa').textContent = ''; $('#counter').textContent = '';
    $('#zh').textContent = st.cat === '需要複習' ? '目前沒有分數低於 75 的單字，太好了！' : '換個分類或搜尋看看';
    $('#phChips').innerHTML = ''; return;
  }
  const x = list[st.idx];
  $('#word').textContent = x.w; $('#ipa').textContent = '/' + x.ipa + '/'; $('#zh').textContent = x.zh;
  $('#counter').textContent = (st.idx + 1) + ' / ' + list.length;
  $('#phChips').innerHTML = x.ph.map(p => `<button class="chip${HARD.has(p) ? ' hard' : ''}" data-ph="${esc(p)}">${esc(p)}</button>`).join('');
  store.set('idx', st.idx); store.set('cat', st.cat);
}
const cur = () => list[st.idx];
function move(d){ if(!list.length) return; st.idx = (st.idx + d + list.length) % list.length; renderWord(); }

function showResult(target, ev){
  const fb = feedback(target, ev); record(target, ev.score, fb.errs);
  const s = ev.score, col = s >= 85 ? 'var(--ok)' : s >= 65 ? 'var(--warn)' : 'var(--red)';
  const verdict = s >= 92 ? '非常標準！' : s >= 85 ? '很好，聽得很清楚' : s >= 70 ? '不錯，還有進步空間' : s >= 45 ? '有點像，再調整一下' : '還需要多練習';
  const heardTxt = ev.rank === 0 ? `辨識結果：<b>${esc(ev.top.trim())}</b>` :
    ev.top ? `被聽成：<b>${esc(ev.top.trim())}</b>${ev.hEntry ? ` <span style="font-family:var(--ipa)">/${esc(ev.hEntry.ipa)}/</span>` : ''}` : '沒有辨識出內容';
  const others = ev.alts.slice(1, 4).map(a => a.t.trim()).filter(Boolean);
  const r = $('#result');
  r.innerHTML = `<div class="score"><div class="ring" style="--p:${s};--c:${col}"><b>${s}</b></div>
    <div><div class="verdict">${verdict}</div><div class="heard">${heardTxt}</div>
    ${ev.rank > 0 ? '<div class="heard">第 ' + (ev.rank + 1) + ' 個候選結果才是正確的字，代表發音有點模糊。</div>' : ''}</div></div>
    ${fb.items.length ? '<ul class="fb">' + fb.items.map(i => '<li>' + i + '</li>').join('') + '</ul>' : ''}
    ${others.length ? `<div class="alt">其他可能的辨識結果：${others.map(esc).join('、')}</div>` : ''}`;
  r.hidden = false;
  { const bad = fb.errs; document.querySelectorAll('#phChips .chip').forEach(c => { if(bad.has(c.dataset.ph)) c.classList.add('err'); }); }
  r.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block:'nearest'});
}
function showError(code){
  const r = $('#result');
  r.innerHTML = `<div class="verdict">沒有完成評分</div><p>${esc(ERRMSG[code] || ('發生錯誤：' + code))}</p>`;
  r.hidden = false;
}
function startPractice(){
  const target = cur(); if(!target) return;
  const mic = $('#mic');
  if(mic.classList.contains('on')){ if(activeRec) activeRec.stop(); return; }
  mic.classList.add('on'); $('#micLabel').textContent = '請說話…（說完會自動停止）';
  document.querySelectorAll('#phChips .chip.err').forEach(c => c.classList.remove('err'));
  listen(res => {
    mic.classList.remove('on'); $('#micLabel').textContent = '按一下，唸出這個字';
    if(res.err){ if(res.err !== 'aborted') showError(res.err); return; }
    showResult(target, evaluate(target, res.alts));
  });
}

/* ---------- 發音說明 ---------- */
function openPh(sym){
  const p = PH[sym]; if(!p) return;
  const grp = (GROUPS.find(g => g[0] === p.g) || ['',''])[1];
  const s = stats.ph[sym];
  const rate = s && s.n >= 3 ? `你的正確率：${Math.round(100 * (1 - s.err / s.n))}%（${s.n} 次）` : '';
  $('#sheetBody').innerHTML = `<div class="grab"></div>
    <div class="shead"><div class="big">${esc(sym)}</div><div><h3>${esc(p.name)}</h3>
    <div class="tags"><span class="tag">${esc(grp)}</span>${p.attr.map(a => `<span class="tag">${esc(a)}</span>`).join('')}</div>
    ${rate ? `<div class="sub" style="margin:6px 0 0">${rate}</div>` : ''}</div></div>
    <dl class="how">
      <div><dt>嘴型</dt><dd>${esc(p.mouth)}</dd></div>
      <div><dt>舌頭</dt><dd>${esc(p.tongue)}</dd></div>
      <div><dt>聲帶</dt><dd>${esc(p.voice)}</dd></div>
      <div class="m"><dt>台灣人常見錯誤</dt><dd>${esc(p.mistake)}</dd></div>
      <div class="t"><dt>小技巧</dt><dd>${esc(p.tip)}</dd></div>
    </dl>
    <div class="sub" style="margin:0">例字（點一下聽發音）</div>
    <div class="exs">${p.ex.map(w => { const e = DICT.get(w.toLowerCase()); return `<button data-say="${esc(w)}">${esc(w)} <small>/${esc(e ? e.ipa : '')}/</small></button>`; }).join('')}</div>
    <button class="primary" data-drill="${esc(sym)}">練習含 /${esc(sym)}/ 的單字</button>`;
  $('#sheet').hidden = false; $('#sheetBg').hidden = false; $('#sheet').scrollTop = 0;
}
function closeSheet(){ $('#sheet').hidden = true; $('#sheetBg').hidden = true; }

function drawVowels(){
  const svg = $('#vowelSvg'), W = svg.clientWidth, H = svg.clientHeight; if(!W) return;
  const pad = 34, top = 30, bot = H - 34, L = pad + 20, R = W - pad, slant = Math.min(90, (R - L) * 0.3);
  const X = (x, y) => { const lx = L + slant * y; return lx + (R - lx) * x; }, Y = y => top + (bot - top) * y;
  const small = W < 420;
  let h = `<path d="M${L},${top} L${R},${top} L${R},${bot} L${L + slant},${bot} Z" fill="none" stroke="var(--line)" stroke-width="2"/>
    <line x1="${(L + R) / 2}" y1="${top}" x2="${(L + slant + R) / 2}" y2="${bot}" stroke="var(--line)" stroke-dasharray="4 4"/>
    <text class="axis" x="${L}" y="${top - 10}">${small ? '前' : '舌頭在前'}</text>
    <text class="axis" x="${R}" y="${top - 10}" text-anchor="end">${small ? '後' : '舌頭在後'}</text>
    <text class="axis" x="6" y="${top + 4}">高</text><text class="axis" x="6" y="${bot}">低</text>`;
  Object.entries(PH).filter(([, p]) => p.pos).forEach(([s, p]) => {
    const cx = X(p.pos[0], p.pos[1]), cy = Y(p.pos[1]);
    h += `<g class="vdot" tabindex="0" role="button" aria-label="${esc(s)}" data-ph="${esc(s)}"><circle cx="${cx}" cy="${cy}" r="18"/><text x="${cx}" y="${cy}">${esc(s)}</text></g>`;
  });
  svg.innerHTML = h;
}
const vro = new ResizeObserver(drawVowels);
function renderGuide(){
  $('#guideGroups').innerHTML = GROUPS.map(([g, name]) => `<div class="ggroup"><h3>${name}</h3><div class="tiles">` +
    Object.entries(PH).filter(([, p]) => p.g === g).map(([s, p]) => {
      const st2 = stats.ph[s], weak = st2 && st2.n >= 3 && st2.err / st2.n > 0.35;
      return `<button class="tile${weak ? ' weak' : ''}" data-ph="${esc(s)}"><span class="s">${esc(s)}</span><span class="e">${esc(p.ex[0])}</span></button>`;
    }).join('') + '</div></div>').join('');
}

/* ---------- 對比練習 ---------- */
function renderPairs(){
  $('#pairList').innerHTML = PAIRS.map(([a, b, f], k) => {
    const cell = (w, side) => { const e = DICT.get(w); return `<div class="pcell"><div class="w">${esc(w)}</div><div class="i">/${esc(e.ipa)}/</div><div class="z">${esc(e.zh)}</div>
      <div class="pbtns"><button data-say="${esc(w)}" aria-label="聽 ${esc(w)}">▶</button><button class="rec" data-rec="${k}:${side}" aria-label="唸 ${esc(w)}">●</button></div>
      <div class="pres" id="pr${k}${side}"></div></div>`; };
    return `<div class="pair"><div class="ph">/${esc(f)}/</div><div class="pw">${cell(a, 0)}${cell(b, 1)}</div></div>`;
  }).join('');
}
function pairRec(btn){
  const [k, side] = btn.dataset.rec.split(':').map(Number), pair = PAIRS[k];
  const target = DICT.get(pair[side]), other = pair[1 - side], out = $('#pr' + k + side);
  if(btn.classList.contains('on')){ if(activeRec) activeRec.stop(); return; }
  btn.classList.add('on'); out.textContent = '請說話…';
  listen(res => {
    btn.classList.remove('on');
    if(res.err){ out.textContent = ERRMSG[res.err] || res.err; return; }
    const ev = evaluate(target, res.alts), fb = feedback(target, ev); record(target, ev.score, fb.errs);
    const heardOther = res.alts[0] && norm(res.alts[0].t).some(t => isMatch(t, other));
    if(ev.rank === 0) out.innerHTML = `<b style="color:var(--ok)">${ev.score} 分</b>，正確！`;
    else if(heardOther){
      const sub = ev.ops && ev.ops.find(o => o.t === 'sub');
      out.innerHTML = `<b style="color:var(--red)">被聽成 ${esc(other)}</b><br>${esc(sub && CONF[sub.a + '>' + sub.b] || '再聽一次兩個字的差別。')}`;
    } else out.innerHTML = `<b style="color:var(--warn)">${ev.score} 分</b>，聽成「${esc((ev.top || '—').trim())}」`;
  });
}

/* ---------- 紀錄頁 ---------- */
function renderStats(){
  const ws = Object.entries(stats.words), att = stats.hist.length;
  if(!att){ $('#statsBody').innerHTML = '<div class="empty">還沒有練習紀錄。到「練習」頁按下麥克風開始吧！</div>'; return; }
  const avg = Math.round(stats.hist.slice(0, 30).reduce((a, h) => a + h.s, 0) / Math.min(att, 30));
  const good = ws.filter(([, s]) => s.best >= 85).length;
  const weak = Object.entries(stats.ph).filter(([, s]) => s.n >= 3).map(([p, s]) => [p, s.err / s.n, s.n]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const review = ws.filter(([, s]) => s.best < 75).sort((a, b) => a[1].best - b[1].best).slice(0, 20);
  $('#statsBody').innerHTML = `<div class="kpis"><div class="kpi"><b>${att}</b><span>練習次數</span></div>
    <div class="kpi"><b>${avg}</b><span>最近平均分</span></div><div class="kpi"><b>${good}</b><span>已熟練單字</span></div></div>
    <h3>最常出錯的音</h3>${weak.length ? '<div class="rows">' + weak.map(([p, r, n]) =>
      `<div class="row"><button class="s" data-ph="${esc(p)}">${esc(p)}</button><div class="bar"><i style="width:${Math.round(r * 100)}%"></i></div><span>${Math.round(r * 100)}%</span></div>`).join('') + '</div><p class="sub" style="margin-top:8px">點音標看發音說明。百分比是含這個音的單字中被判定有問題的比例。</p>'
      : '<div class="empty">再多練幾個字，這裡就會分析出你的弱點音。</div>'}
    <h3>需要複習的單字</h3>${review.length ? '<div class="list">' + review.map(([w, s]) => `<button data-go="${esc(w)}">${esc(w)}<em>${s.best}</em></button>`).join('') + '</div>'
      : '<div class="empty">沒有低於 75 分的單字。</div>'}
    <button class="ghost danger" id="resetBtn">清除所有紀錄</button>`;
}

/* ---------- 頁籤與事件 ---------- */
function show(v){
  document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== 'v-' + v);
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if(v === 'guide'){ renderGuide(); requestAnimationFrame(drawVowels); }
  if(v === 'stats') renderStats();
  window.scrollTo(0, 0);
}
function goWord(w){
  st.ph = null; st.q = ''; $('#search').value = ''; st.cat = '全部'; $('#catSel').value = '全部';
  buildList(); st.idx = Math.max(0, list.findIndex(x => x.w === w)); renderWord(); show('practice');
}

$('#catSel').innerHTML = CATS.map(c => `<option>${c}</option>`).join('');
if(!CATS.includes(st.cat)) st.cat = '全部';
$('#catSel').value = st.cat;
$('#catSel').addEventListener('change', e => { st.cat = e.target.value; st.ph = null; st.idx = 0; buildList(); renderWord(); });
$('#search').addEventListener('input', e => { st.q = e.target.value; st.idx = 0; buildList(); renderWord(); });
$('#prev').addEventListener('click', () => move(-1));
$('#next').addEventListener('click', () => move(1));
$('#rand').addEventListener('click', () => { if(list.length){ st.idx = Math.floor(Math.random() * list.length); renderWord(); } });
$('#playN').addEventListener('click', () => cur() && say(cur().w, 0.9));
$('#playS').addEventListener('click', () => cur() && say(cur().w, 0.5));
$('#mic').addEventListener('click', startPractice);
$('#sheetBg').addEventListener('click', closeSheet);
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.v)));

document.addEventListener('click', e => {
  const t = e.target.closest('[data-ph],[data-say],[data-drill],[data-rec],[data-go],#clearPh,#resetBtn,#resetYes');
  if(!t) return;
  if(t.id === 'clearPh'){ st.ph = null; st.idx = 0; buildList(); renderWord(); return; }
  if(t.id === 'resetBtn'){ t.outerHTML = '<div class="empty">確定要清除所有紀錄嗎？<br><button class="ghost danger" id="resetYes">確定清除</button></div>'; return; }
  if(t.id === 'resetYes'){ stats.words = {}; stats.ph = {}; stats.hist = []; store.set('stats', stats); renderStats(); return; }
  if(t.dataset.say){ say(t.dataset.say, 0.85); return; }
  if(t.dataset.rec){ pairRec(t); return; }
  if(t.dataset.go){ goWord(t.dataset.go); return; }
  if(t.dataset.drill){ closeSheet(); st.ph = t.dataset.drill; st.q = ''; $('#search').value = ''; st.idx = 0; buildList(); renderWord(); show('practice'); return; }
  if(t.dataset.ph) openPh(t.dataset.ph);
});
document.addEventListener('keydown', e => {
  if(e.key === 'Escape') closeSheet();
  if((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('vdot')){ e.preventDefault(); openPh(e.target.dataset.ph); }
});

/* 安裝 */
let deferred = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const iOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
if(iOS && !standalone) $('#installBtn').hidden = false;
$('#installBtn').addEventListener('click', async () => {
  if(deferred){ deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; return; }
  $('#sheetBody').innerHTML = `<div class="grab"></div><h3>加入 iPhone 主畫面</h3>
    <ol><li>用 <b>Safari</b> 開啟這個網址</li><li>點下方的「分享」按鈕（方框加向上箭頭）</li><li>選「加入主畫面」，再按「新增」</li></ol>
    <p class="sub">之後就能像 App 一樣從主畫面開啟。</p><button class="primary" id="closeS">知道了</button>`;
  $('#sheet').hidden = false; $('#sheetBg').hidden = false; $('#closeS').onclick = closeSheet;
});

if(!SR) $('#srNote').textContent = ERRMSG.unsupported;
else $('#srNote').textContent = '分數依手機的英文語音辨識結果估算，請在安靜的地方練習。';

buildList(); renderWord(); renderPairs();
vro.observe($('#vowelSvg'));
if('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

window.__pc = {evaluate, feedback, DICT, WORDS, align};
}
