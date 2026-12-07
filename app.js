// ---- Yıldız animasyonu
(function createStars(){
  const starsContainer = document.getElementById('starsBackground');
  for (let i=0;i<100;i++){
    const s=document.createElement('div'); s.className='star';
    s.style.left=Math.random()*100+'%';
    s.style.top=Math.random()*100+'%';
    s.style.animationDelay=Math.random()*3+'s';
    starsContainer.appendChild(s);
  }
})();

// ---- Fikstür: GitHub Actions çıktısı. Pages kopyası çevrimdışı kaynak yedeğidir.
const FIXTURE_REMOTE = "https://raw.githubusercontent.com/yavuzselimtrk/ts-next-match/main/data/fixtures.json";
const FIXTURE_LOCAL = "./data/fixtures.json";
const TZ = "Europe/Istanbul";
const dateOptions = { timeZone: TZ, day: "numeric", month: "long", year: "numeric" };
const timeOptions = { timeZone: TZ, hour: "2-digit", minute: "2-digit" };
let MATCHES = [];
let fixtureState = "loading";
let checkedAt = 0;

async function refreshFixtures() {
  for (const url of [FIXTURE_REMOTE, FIXTURE_LOCAL]) {
    try {
      const res = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(7000) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const check = Date.parse(data.checkedAt);
      if (!Number.isFinite(check) || !Array.isArray(data.matches)) throw new Error("Geçersiz fikstür");
      const matches = data.matches.filter(m => typeof m.opponent === "string" && typeof m.home === "boolean" &&
        m.competition === "TSL" && (m.day === null || /^\d{4}-\d{2}-\d{2}$/.test(m.day)) &&
        (m.date === null || Number.isFinite(Date.parse(m.date))));
      if (matches.length !== data.matches.length) throw new Error("Geçersiz maç");
      if (check < checkedAt) continue;
      MATCHES = matches.sort((a,b) => (a.day || "9999").localeCompare(b.day || "9999") ||
        (a.date || "").localeCompare(b.date || ""));
      checkedAt = check;
      fixtureState = url === FIXTURE_REMOTE ? "updated" : "cached";
      draw();
      return;
    } catch (error) { console.warn("Fikstür kaynağı okunamadı:", error); }
  }
  fixtureState = checkedAt ? "cached" : "error";
  draw();
}

const escapeHTML = value => String(value).replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const normalized = value => value.toLocaleLowerCase('tr-TR').normalize('NFKD')
  .replace(/\p{M}/gu, '').replace(/ı/g, 'i');
const todayInIstanbul = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());
const dateLabel = match => match.day
  ? new Date(match.day + 'T12:00:00+03:00').toLocaleDateString('tr-TR', dateOptions)
  : 'Tarih açıklanmadı';

const COMP_NAMES  = { TSL: "Trendyol Süper Lig" };
const COMP_EMOJIS = { TSL: "🇹🇷" };

// ---- DOM helpers
const $  = sel => document.querySelector(sel);
const toDate = iso => new Date(iso);

// ---- Filtreler
function getFilteredMatches(){
  const homeVal = $('#homeFilter').value;  // all | home | away
  const compVal = $('#compFilter').value;  // all | TSL
  const q = normalized($('#searchInput').value.trim());

  return MATCHES.filter(m => {
    const byHome = homeVal === 'all' ? true : (homeVal === 'home' ? m.home : !m.home);
    const byComp = compVal === 'all' ? true : m.competition === compVal;
    const bySearch = q ? normalized(m.opponent).includes(q) : true;
    return byHome && byComp && bySearch;
  });
}

function upcoming(list) {
  const now = Date.now();
  const today = todayInIstanbul();
  return list.filter(m => m.date ? Date.parse(m.date) > now : !m.day || m.day >= today);
}

function getNextMatch(list){
  return upcoming(list)[0];
}

// ---- CANLI SKOR (Maçkolik) ---------------------------------------------------
// Uç nokta + CORS fallback sıralı denemeler
const LIVE_URL = "https://goapi.mackolik.com/livedata?group=0";

async function fetchJSON(url){
  const r = await fetch(url, { cache:"no-store" });
  if(!r.ok) throw new Error("HTTP "+r.status);
  return r.json();
}

async function fetchLiveTS(){
  // 1) Doğrudan
  try { return parseLive(await fetchJSON(LIVE_URL)); } catch(_){}
  // 2) allorigins
  try { return parseLive(await fetchJSON("https://api.allorigins.win/raw?url="+encodeURIComponent(LIVE_URL))); } catch(_){}
  // 3) isomorphic-cors
  try { return parseLive(await fetchJSON("https://cors.isomorphic-git.org/"+LIVE_URL)); } catch(e){
    console.warn("Live fetch failed:", e);
    return null;
  }
}

// Farklı alan adları için esnek ayrıştırma
function parseLive(data){
  const items = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []);
  const ts = items.filter(it=>{
    const h = (it.homeTeamName || it.homeName || it.HomeTeam || it.hTeam || "").toString();
    const a = (it.awayTeamName || it.awayName || it.AwayTeam || it.aTeam || "").toString();
    return /trabzonspor/i.test(h) || /trabzonspor/i.test(a);
  }).map(it=>{
    const home  = (it.homeTeamName || it.homeName || it.HomeTeam || it.hTeam || "").toString();
    const away  = (it.awayTeamName || it.awayName || it.AwayTeam || it.aTeam || "").toString();
    const hs    = Number(it.homeScore ?? it.HomeScore ?? it.hScore ?? it.hs ?? 0);
    const as    = Number(it.awayScore ?? it.AwayScore ?? it.aScore ?? it.as ?? 0);
    const minute= it.minute ?? it.Min ?? it.mn ?? null;
    const status= (it.status ?? it.Status ?? "").toString().toLowerCase(); // live/finished/notstarted
    return { home, away, hs, as, minute, status };
  });
  return ts[0] || null; // aynı anda tek TS maçı varsayıyoruz
}

// ---- Render ------------------------------------------------------------------
function renderCountdown(nextMatch){
  const el = $('#countdown');
  if(!nextMatch?.date){ el.innerHTML = ''; return; }

  const now = new Date();
  const target = toDate(nextMatch.date);
  const diff = target - now;
  if(diff <= 0){ el.innerHTML = ''; return; }

  const days    = Math.floor(diff / (1000*60*60*24));
  const hours   = Math.floor((diff%(1000*60*60*24))/(1000*60*60));
  const minutes = Math.floor((diff%(1000*60*60))/(1000*60));
  const seconds = Math.floor((diff%(1000*60))/1000);

  el.innerHTML = `
    <div class="time-box"><div class="time-value">${days}</div><div class="time-label">GÜN</div></div>
    <div class="time-box"><div class="time-value">${hours}</div><div class="time-label">SAAT</div></div>
    <div class="time-box"><div class="time-value">${minutes}</div><div class="time-label">DAKİKA</div></div>
    <div class="time-box"><div class="time-value">${seconds}</div><div class="time-label">SANİYE</div></div>
  `;
}

function renderNextMatchCard(nextMatch, live){
  const el = $('#nextMatchCard');
  // Canlı skor, gelecek fikstür boş olsa da bağımsız gösterilir.
  if(live && (live.status.includes("live") || live.minute!=null)){
    el.classList.add('live-box');
    el.innerHTML = `
      <h3>🔴 Canlı Maç <span class="live-badge">LIVE</span></h3>
      <div class="match-details"><strong>${escapeHTML(live.home)} vs ${escapeHTML(live.away)}</strong></div>
      <div class="scoreline">${live.hs} - ${live.as}</div>
      <div class="match-details">${live.minute ? escapeHTML(live.minute) + "'" : "Devam ediyor"}</div>
    `;
    return;
  } else {
    el.classList.remove('live-box');
  }

  if (!nextMatch) {
    const title = fixtureState === "loading" ? "Fikstür yükleniyor…" :
      fixtureState === "error" || fixtureState === "cached" || Date.now() - checkedAt > 24 * 3600000
        ? "Güncel fikstür doğrulanamadı"
        : "Açıklanmış yeni lig maçı yok";
    el.innerHTML = `<h3>${title}</h3>`;
    return;
  }

  const opponent = escapeHTML(nextMatch.opponent);
  const time = nextMatch.date
    ? toDate(nextMatch.date).toLocaleTimeString('tr-TR', timeOptions)
    : 'Saat açıklanmadı';
  // normal kart
  el.innerHTML = `
    <h3>Bir Sonraki Maç</h3>
    <div class="match-details">
      <strong>${nextMatch.home ? '🏠 TRABZONSPOR' : '✈️ ' + opponent}
        - ${nextMatch.home ? opponent : 'TRABZONSPOR 🐺'}</strong>
    </div>
    <div class="match-details">
      📅 ${dateLabel(nextMatch)}
    </div>
    <div class="match-details">
      🕐 ${time}
    </div>
    <div class="competition">${COMP_EMOJIS[nextMatch.competition]} ${COMP_NAMES[nextMatch.competition]}</div>
  `;
}

function renderList(list){
  const el = $('#matchesList');
  list = upcoming(list);

  if(list.length === 0){
    el.innerHTML = `<div class="match-item"><div class="match-text">${fixtureState === 'loading' ? 'Yükleniyor…' : 'Gösterilecek maç bulunamadı.'}</div></div>`;
    return;
  }

  el.innerHTML = list
    .slice(0, 40)
    .map(m => {
      const homeName = 'Trabzonspor';
      const awayName = escapeHTML(m.opponent);
      const oppLine = m.home ? `${homeName} vs ${awayName}` : `${awayName} vs ${homeName}`;
      return `
        <div class="match-item">
          <div class="match-text">
            <div class="match-opponents">${oppLine}</div>
            <div class="match-meta">
              ${dateLabel(m)}
              • ${m.date ? toDate(m.date).toLocaleTimeString('tr-TR', timeOptions) : 'Saat açıklanmadı'}
              • ${m.home ? 'Ev' : 'Deplasman'}
              • ${COMP_NAMES[m.competition]}
            </div>
          </div>
        </div>
      `;
    }).join('');
}

// ---- Çizim & döngüler --------------------------------------------------------
let countdownMatchId;
function draw(){
  const list = getFilteredMatches();
  const next = getNextMatch(list) || getNextMatch(MATCHES);
  countdownMatchId = next?.id;
  renderCountdown(next);
  renderNextMatchCard(next, window.__LIVE_TS__);
  renderList(list);
  const stamp = checkedAt ? new Date(checkedAt).toLocaleString('tr-TR', { timeZone: TZ }) : '';
  const stale = checkedAt && Date.now() - checkedAt > 24 * 3600000;
  $('#fixtureStatus').textContent = !checkedAt
    ? (fixtureState === 'error' ? 'Fikstür alınamadı. ' : '')
    : (stale || fixtureState === 'cached' ? 'Son kayıtlı veri: ' : 'Son kontrol: ') + stamp + ' (TSİ) • ';
}

// filtre olayları
document.getElementById('homeFilter').addEventListener('change', draw);
document.getElementById('compFilter').addEventListener('change', draw);
document.getElementById('searchInput').addEventListener('input', draw);

// geri sayım saniyede 1 yenilensin
setInterval(()=>{
  const list = getFilteredMatches();
  const next = getNextMatch(list) || getNextMatch(MATCHES);
  if (next?.id !== countdownMatchId) draw();
  else renderCountdown(next);
}, 1000);

// canlı skoru 15 sn’de bir güncelle
async function pollLive(){
  window.__LIVE_TS__ = await fetchLiveTS(); // null olabilir (canlı yoksa / CORS engeli varsa)
  draw();
}
(async ()=>{ await pollLive(); })();
setInterval(pollLive, 15000);

// ilk çizim
draw();


refreshFixtures();
setInterval(refreshFixtures, 15 * 60 * 1000);
