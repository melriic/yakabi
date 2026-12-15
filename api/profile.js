// Page d'un profil partagé : yester.fyi/lea.m (règle de réécriture dans vercel.json).
// La question du jour, le post de la personne (flouté) à côté du tien, et le temps qu'il reste.
// Le post flouté est une miniature de 48 px de son dernier Yester, déjà floutée par le serveur (un
// dégradé s'il n'a jamais posté) : la vraie photo n'est jamais envoyée ici.

export const config = { runtime: 'edge' };

const GRAPHQL_URL = 'https://graphql-rjdg7gxdea-ez.a.run.app';
const APP_ID = '6812065877';
const STORE_URL = `https://apps.apple.com/app/id${APP_ID}`;
const DEFAULT_IMAGE = 'https://yester.fyi/images/logo.webp';

const TEXT = {
  fr: {
    preview: (date) => `${date}, tu faisais quoi ?`,
    question: 'Tu faisais quoi ?',
    you: 'Toi',
    next: 'Nouvelle date dans',
    answer: (name) => `Répondre à ${name}`,
    missingTitle: 'Ce profil n’existe pas.',
    missingHint: 'Le pseudo a peut-être changé.',
    download: 'Découvrir Yester',
  },
  en: {
    preview: (date) => `${date}, what were you doing?`,
    question: 'What were you doing?',
    you: 'You',
    next: 'New date in',
    answer: (name) => `Reply to ${name}`,
    missingTitle: 'This profile doesn’t exist.',
    missingHint: 'The username may have changed.',
    download: 'Discover Yester',
  },
};

export default async function handler(request) {
  const lang = /^fr/i.test(request.headers.get('accept-language') || '') ? 'fr' : 'en';
  const t = TEXT[lang];
  const timeZone = validZone(request.headers.get('x-vercel-ip-timezone'));
  const origin = new URL(request.url).origin;
  const username = (new URL(request.url).searchParams.get('username') || '').toLowerCase();

  if (!/^[a-z0-9._]{3,20}$/.test(username)) return page({ lang, t, timeZone, origin, status: 404 });
  let profile;
  try {
    profile = await fetchProfile(username);
  } catch (error) {
    console.error('profile', username, error);
    // Serveur injoignable : le lien marche quand même dans l'app, sans la photo.
    return page({ lang, t, timeZone, origin, profile: { username, found: false }, status: 200, cache: 'no-store' });
  }
  return profile ? page({ lang, t, timeZone, origin, profile, status: 200 }) : page({ lang, t, timeZone, origin, status: 404 });
}

function validZone(zone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone || undefined });
    return zone || 'Europe/Paris';
  } catch {
    return 'Europe/Paris';
  }
}

async function fetchProfile(username) {
  const response = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: 'query($u: String!) { getPublicProfile(username: $u) { username name profileImageUrl teaserUrl } }',
      variables: { u: username },
    }),
    signal: AbortSignal.timeout(6000),
  });
  const { data, errors } = await response.json();
  if (errors || !data) throw new Error(errors?.[0]?.message || `HTTP ${response.status}`);
  return data.getPublicProfile;
}

/**
 * Partie en cours : elle change chaque jour à 20 h, heure locale. Date du souvenir tirée de la
 * partie, comme functions/game-period-service-v2.js (generateSeededRandomDate).
 * Fonction autonome : elle tourne ici, puis à nouveau dans le navigateur, à l'heure du visiteur.
 */
function currentGame(now, timeZone) {
  const parts = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(now).forEach((part) => { parts[part.type] = Number(part.value); });
  const start = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - (parts.hour >= 20 ? 0 : 1)));
  const period = start.toISOString().slice(0, 10);

  let seed = 0;
  for (let i = 0; i < period.length; i++) seed = ((seed << 5) - seed + period.charCodeAt(i)) | 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  const min = Date.UTC(2015, 0, 1);
  const memory = min + (((r ^ (r >>> 14)) >>> 0) / 4294967296) * (start.getTime() - min);

  const elapsed = parts.hour * 3600 + parts.minute * 60 + parts.second;
  return { period, memory, left: (20 * 3600 - elapsed + 86400) % 86400 || 86400 };
}

function formatDate(memory, lang, month = 'short') {
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    timeZone: 'UTC', day: 'numeric', month, year: 'numeric',
  }).format(memory);
}

function formatLeft(seconds) {
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');
}

/** Couleurs du post flouté : propres à la personne, différentes chaque jour, stables entre deux visites. */
function blurColors(text) {
  let hash = 7;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  const other = (hue + 130 + (hash >>> 9) % 100) % 360;
  const x = 22 + (hash >>> 5) % 30;
  const y = 20 + (hash >>> 13) % 28;
  return `radial-gradient(circle at ${x}% ${y}%,hsl(${hue} 62% 70%) 0,transparent 46%),`
    + `radial-gradient(circle at ${100 - x}% ${100 - y}%,hsl(${other} 42% 42%) 0,transparent 52%),`
    + `linear-gradient(165deg,hsl(${hue} 42% 50%),hsl(${other} 34% 24%))`;
}

function versionOf(text) {
  let hash = 7;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

function page({ lang, t, profile, status, cache, origin, timeZone = 'Europe/Paris' }) {
  const e = escapeHtml;
  const fullName = profile ? (profile.name || '').trim() || profile.username : '';
  const name = fullName.split(/\s+/)[0];
  const photo = profile && /^https:\/\//.test(profile.profileImageUrl || '') ? profile.profileImageUrl : '';
  const link = profile ? `https://yester.fyi/${profile.username}` : 'https://yester.fyi/';
  const game = currentGame(new Date(), timeZone);
  // Aperçu du lien : "12 juin 2018, tu faisais quoi ?" puis "Répondre à Sam".
  const teaser = profile && /^https:\/\/firebasestorage\.googleapis\.com\//.test(profile.teaserUrl || '') ? profile.teaserUrl : '';
  // Image de l'aperçu (api/apercu.js) ; `v` change avec le Yester, pour ne pas resservir l'ancienne.
  const preview = profile && profile.found !== false
    ? `${origin}/api/apercu?username=${profile.username}&v=${versionOf(teaser + photo)}` : DEFAULT_IMAGE;
  const title = profile ? t.preview(formatDate(game.memory, lang, 'long')) : 'Yester';
  const description = profile ? t.answer(name) : t.missingTitle;

  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${e(title)}</title>
<meta name="description" content="${e(description)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0b0b0a">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="Yester">
<meta property="og:url" content="${e(link)}">
<meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(description)}">
<meta property="og:image" content="${e(preview)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="apple-itunes-app" content="app-id=${APP_ID}${profile ? `, app-argument=${e(link)}` : ''}">
<style>
*{box-sizing:border-box;margin:0}
body{background:#0b0b0a;color:#f4f1ea;font-family:'SF Pro Rounded',ui-rounded,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
a:focus-visible{outline:3px solid #f2b544;outline-offset:3px}
.bg{position:fixed;inset:-60px;z-index:-1;overflow:hidden}
.bg img{width:100%;height:100%;object-fit:cover;filter:blur(40px) saturate(1.1)}
.bg::after{content:"";position:absolute;inset:0;background:rgba(0,0,0,.64)}
main{min-height:100vh;min-height:100svh;max-width:430px;margin:0 auto;padding:32px 24px max(24px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center}
.center{flex:1;width:100%;display:flex;flex-direction:column;justify-content:center;padding-bottom:28px}
h1{font-size:clamp(40px,12.5vw,52px);line-height:1.05;font-weight:900;letter-spacing:-.02em}
h1 span{display:block;margin-top:6px;font-size:clamp(24px,7vw,28px);line-height:1.2;font-weight:500;letter-spacing:0;color:rgba(244,241,234,.8)}
.posts{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:36px}
.post{position:relative;aspect-ratio:4/5;border-radius:26px;overflow:hidden;display:flex;align-items:center;justify-content:center;isolation:isolate}
.blur{position:absolute;inset:-40px;z-index:-1;filter:blur(26px) brightness(.78)}
.teaser{position:absolute;inset:-28px;z-index:-1;width:calc(100% + 56px);height:calc(100% + 56px);object-fit:cover;filter:blur(9px) brightness(.8)}
.post b{position:absolute;left:10px;right:10px;bottom:13px;font-size:16px;line-height:20px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who{width:76px;height:76px;padding:3px;border:2px solid #f4f1ea;border-radius:50%}
.who>*{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;object-fit:cover;background:#262522;font-size:28px;font-weight:800}
.you{border:2px dashed rgba(244,241,234,.6);background:rgba(255,255,255,.08)}
.you b{bottom:11px}
.next{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:800;color:#f2b544}
.next time{font-variant-numeric:tabular-nums}
.cta{display:flex;align-items:center;justify-content:center;width:100%;min-height:58px;margin-top:14px;padding:0 20px;border-radius:29px;background:#f4f1ea;color:#0b0b0a;font-size:18px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.missing{font-size:30px}
.hint{margin-top:12px;font-size:16px;line-height:1.45;font-weight:600;color:#d6d1c6}
</style>
</head>
<body>
${photo ? `<div class="bg" aria-hidden="true"><img src="${e(photo)}" alt=""></div>` : ''}
<main>
${profile ? `<div class="center">
<h1><time id="date">${e(formatDate(game.memory, lang))}</time><span>${e(t.question)}</span></h1>
<div class="posts">
<div class="post"><div class="blur" id="blur" style="background:${blurColors(profile.username + game.period)}"></div>${teaser ? `<img class="teaser" src="${e(teaser)}" alt="" onerror="this.remove()">` : ''}<div class="who">${photo ? `<img src="${e(photo)}" alt="">` : `<span aria-hidden="true">${e([...name][0].toUpperCase())}</span>`}</div><b>${e(name)}</b></div>
<a class="post you" href="${STORE_URL}" aria-label="${e(t.answer(name))}"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><b>${e(t.you)}</b></a>
</div>
</div>
<p class="next"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${e(t.next)} <time id="left">${formatLeft(game.left)}</time></p>
<a class="cta" href="${STORE_URL}">${e(t.answer(name))}</a>
<script>
// À l'heure du visiteur (la page est gardée quelques minutes par Vercel).
${currentGame}
${formatDate}
${formatLeft}
${blurColors}
(function () {
  var zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', shown = '';
  function tick() {
    var game = currentGame(new Date(), zone);
    document.getElementById('left').textContent = formatLeft(game.left);
    if (game.period === shown) return;
    shown = game.period;
    document.getElementById('date').textContent = formatDate(game.memory, '${lang}');
    document.getElementById('blur').style.background = blurColors('${e(profile.username)}' + game.period);
  }
  tick();
  setInterval(tick, 1000);
})();
</script>`
    : `<div class="center"><h1 class="missing">${e(t.missingTitle)}</h1>
<p class="hint">${e(t.missingHint)}</p></div>
<a class="cta" href="${STORE_URL}">${e(t.download)}</a>`}
</main>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Gardée 5 min par Vercel (un lien très partagé ne sollicite presque pas le serveur), mais
      // jamais au-delà de 20 h : l'aperçu porte la date du jour.
      'cache-control': cache || `public, max-age=0, s-maxage=${Math.min(300, game.left)}`,
      vary: 'Accept-Language',
      'x-robots-tag': 'noindex',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  });
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
