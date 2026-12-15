// Page d'un profil partagé : yester.fyi/lea.m (règle de réécriture dans vercel.json).
// Aperçu iMessage / WhatsApp avec la photo et le nom ; "Voir le profil" ouvre l'app, ou l'App Store.
// Aucun Yester ici : ils restent dans l'app, entre ceux qui ont joué le même jour.

export const config = { runtime: 'edge' };

const GRAPHQL_URL = 'https://graphql-rjdg7gxdea-ez.a.run.app';
const APP_ID = '6812065877';
const STORE_URL = `https://apps.apple.com/app/id${APP_ID}`;
const DEFAULT_IMAGE = 'https://yester.fyi/images/logo.webp';

const TEXT = {
  fr: {
    title: (name) => `${name} est sur Yester`,
    description: 'Découvre ce que vous faisiez tous les deux ce jour-là.',
    open: 'Voir le profil',
    hint: 'Une nouvelle date chaque jour. Poste ta photo de ce jour-là.',
    missingTitle: 'Ce profil n’existe pas.',
    missingHint: 'Le pseudo a peut-être changé.',
    download: 'Découvrir Yester',
  },
  en: {
    title: (name) => `${name} is on Yester`,
    description: 'Discover what you were both doing that day.',
    open: 'View profile',
    hint: 'A new date every day. Share your photo from that day.',
    missingTitle: 'This profile doesn’t exist.',
    missingHint: 'The username may have changed.',
    download: 'Discover Yester',
  },
};

export default async function handler(request) {
  const lang = /^fr/i.test(request.headers.get('accept-language') || '') ? 'fr' : 'en';
  const t = TEXT[lang];
  const username = (new URL(request.url).searchParams.get('username') || '').toLowerCase();

  if (!/^[a-z0-9._]{3,20}$/.test(username)) return page({ lang, t, status: 404 });
  let profile;
  try {
    profile = await fetchProfile(username);
  } catch (error) {
    console.error('profile', username, error);
    // Serveur injoignable : le lien marche quand même dans l'app, sans la photo.
    return page({ lang, t, profile: { username }, status: 200, cache: 'no-store' });
  }
  return profile ? page({ lang, t, profile, status: 200 }) : page({ lang, t, status: 404 });
}

async function fetchProfile(username) {
  const response = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: 'query($u: String!) { getPublicProfile(username: $u) { username name profileImageUrl } }',
      variables: { u: username },
    }),
    signal: AbortSignal.timeout(6000),
  });
  const { data, errors } = await response.json();
  if (errors || !data) throw new Error(errors?.[0]?.message || `HTTP ${response.status}`);
  return data.getPublicProfile;
}

function page({ lang, t, profile, status, cache }) {
  const name = profile ? profile.name || profile.username : '';
  const photo = profile && /^https:\/\//.test(profile.profileImageUrl || '') ? profile.profileImageUrl : '';
  const title = profile ? t.title(name) : 'Yester';
  const link = profile ? `https://yester.fyi/${profile.username}` : 'https://yester.fyi/';
  const e = escapeHtml;

  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${e(title)}</title>
<meta name="description" content="${e(t.description)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0b0b0a">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="Yester">
<meta property="og:url" content="${e(link)}">
<meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(t.description)}">
<meta property="og:image" content="${e(photo || DEFAULT_IMAGE)}">
<meta name="twitter:card" content="summary">
<meta name="apple-itunes-app" content="app-id=${APP_ID}${profile ? `, app-argument=${e(link)}` : ''}">
<style>
*{box-sizing:border-box;margin:0}
body{min-height:100vh;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:40px 24px;background:#0b0b0a;color:#f4f1ea;font-family:ui-rounded,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;overflow-x:hidden}
.bg{position:fixed;inset:-60px;z-index:-1;overflow:hidden}
.bg img{width:100%;height:100%;object-fit:cover;filter:blur(45px)}
.bg::after{content:"";position:absolute;inset:0;background:rgba(11,11,10,.66)}
main{width:100%;max-width:360px;display:flex;flex-direction:column;align-items:center}
.photo{width:176px;height:176px;padding:6px;border:2px solid #f4f1ea;border-radius:50%}
.photo>*{display:flex;width:100%;height:100%;border-radius:50%;object-fit:cover;align-items:center;justify-content:center;background:#262522;font:400 64px 'New York',ui-serif,Georgia,serif}
h1{margin-top:26px;font:400 38px/1.15 'New York',ui-serif,Georgia,serif;overflow-wrap:anywhere}
.user{margin-top:4px;font-size:16px;font-weight:700;color:#d6d1c6}
.hint{margin-top:22px;font-size:16px;line-height:1.45;font-weight:600;color:#d6d1c6;text-wrap:balance}
.cta{display:inline-flex;align-items:center;height:56px;margin-top:32px;padding:0 30px;border-radius:28px;background:#f4f1ea;color:#0b0b0a;font-size:17px;font-weight:800;text-decoration:none}
.cta:focus-visible{outline:3px solid #f2b544;outline-offset:3px}
</style>
</head>
<body>
${photo ? `<div class="bg" aria-hidden="true"><img src="${e(photo)}" alt=""></div>` : ''}
<main>
${profile ? `<div class="photo">${photo ? `<img src="${e(photo)}" alt="">` : `<span aria-hidden="true">${e(name.charAt(0).toUpperCase())}</span>`}</div>
<h1>${e(name)}</h1>
<p class="user">@${e(profile.username)}</p>
<p class="hint">${e(t.hint)}</p>
<a class="cta" id="open" href="${STORE_URL}" data-app="yester://profile/${e(profile.username)}">${e(t.open)}</a>`
    : `<h1>${e(t.missingTitle)}</h1>
<p class="hint">${e(t.missingHint)}</p>
<a class="cta" href="${STORE_URL}">${e(t.download)}</a>`}
</main>
${profile ? `<script>
// iPhone : l'app si elle est installée, sinon l'App Store.
document.getElementById('open').addEventListener('click', function (event) {
  if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
  event.preventDefault();
  var store = this.href;
  var timer = setTimeout(function () { if (!document.hidden) location.href = store; }, 1600);
  document.addEventListener('visibilitychange', function () { if (document.hidden) clearTimeout(timer); }, { once: true });
  location.href = this.dataset.app;
});
</script>` : ''}
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Gardée 5 min par Vercel : un lien partagé à beaucoup de monde ne sollicite presque pas le serveur.
      'cache-control': cache || 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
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
