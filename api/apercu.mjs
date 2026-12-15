// Image d'aperçu d'un lien de profil (Messages, WhatsApp…) : le dernier Yester flouté en fond, la
// photo de profil et "Répondre à @sam_b". Appelée par la page api/profile.js (og:image).
// Fonction Node (pas "edge" : l'outil d'image y renvoie une image vide sans erreur).
// En .mjs : Vercel convertit les .js en CommonJS, d'où l'outil d'image ne peut pas être chargé.
 
import { ImageResponse } from '@vercel/og';

const GRAPHQL_URL = 'https://graphql-rjdg7gxdea-ez.a.run.app';
const IVORY = '#f4f1ea';

const FALLBACK = '/images/logo.webp';

export default async function handler(req, res) {
  const username = String(req.query.username || '').toLowerCase();
  if (!/^[a-z0-9._]{3,20}$/.test(username)) return res.status(404).send('Not found');

  const lang = /^en/i.test(req.headers['accept-language'] || '') ? 'en' : 'fr';
  const profile = await fetchProfile(username).catch(() => null);
  try {
    const png = await render(username, `${lang === 'fr' ? 'Répondre à' : 'Reply to'} @${username}`, profile);
    if (!png.length) throw new Error('image vide');
    res.setHeader('content-type', 'image/png');
    // Complète : gardée un jour (l'adresse change avec le Yester). Sinon, vite refaite.
    res.setHeader('cache-control', profile ? 'public, max-age=86400, s-maxage=86400' : 'public, max-age=0, s-maxage=30');
    res.setHeader('vary', 'Accept-Language');
    return res.status(200).send(png);
  } catch (error) {
    // Jamais d'aperçu cassé : la photo de profil, sinon le logo.
    console.error('apercu', username, error);
    res.setHeader('cache-control', 'no-store');
    return res.redirect(302, /^https:\/\//.test(profile?.profileImageUrl || '') ? profile.profileImageUrl : FALLBACK);
  }
}

async function render(username, text, profile) {
  const [teaser, photo, font] = await Promise.all([
    loadImage(profile?.teaserUrl), loadImage(profile?.profileImageUrl), loadFont(text + username[0].toUpperCase()),
  ]);
  const image = new ImageResponse(
    box({ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', position: 'relative', background: gradient(username) }, [
      teaser && picture(teaser, { position: 'absolute', top: 0, left: 0, width: 1200, height: 630 }),
      box({ position: 'absolute', top: 0, left: 0, width: 1200, height: 630, background: 'rgba(0,0,0,0.42)' }),
      box({ flexDirection: 'column', alignItems: 'center' }, [
        box({ width: 268, height: 268, padding: 10, border: `7px solid ${IVORY}`, borderRadius: 134 }, [
          photo
            ? picture(photo, { width: 234, height: 234, borderRadius: 117 })
            : box({ width: 234, height: 234, borderRadius: 117, background: '#262522', alignItems: 'center', justifyContent: 'center', fontSize: 110 }, username[0].toUpperCase()),
        ]),
        box({ marginTop: 40, fontSize: text.length > 24 ? 66 : 80, letterSpacing: -1 }, text),
      ]),
    ], { color: IVORY, fontFamily: font ? 'Nunito' : undefined }),
    {
      width: 1200,
      height: 630,
      fonts: font ? [{ name: 'Nunito', data: font, weight: 900, style: 'normal' }] : undefined,
    },
  );
  return Buffer.from(await image.arrayBuffer());
}

async function fetchProfile(username) {
  const response = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: 'query($u: String!) { getPublicProfile(username: $u) { profileImageUrl teaserUrl } }',
      variables: { u: username },
    }),
    signal: AbortSignal.timeout(5000),
  });
  return (await response.json()).data?.getPublicProfile ?? null;
}

/** Image en data URL, null si absente ou dans un format non géré (JPEG et PNG seulement). */
async function loadImage(url) {
  if (!/^https:\/\//.test(url || '')) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const type = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : null;
    if (!type || bytes.length > 5_000_000) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  } catch {
    return null;
  }
}

/** Nunito Black (la plus proche de SF Rounded, qu'Apple réserve à ses appareils), lettres utiles seulement. */
async function loadFont(text) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Nunito:wght@900&text=${encodeURIComponent(text)}`, { signal: AbortSignal.timeout(4000) })).text();
    const url = css.match(/src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url, { signal: AbortSignal.timeout(4000) })).arrayBuffer() : null;
  } catch {
    return null;
  }
}

function gradient(text) {
  let hash = 7;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  return `linear-gradient(150deg, hsl(${hue}, 45%, 52%), hsl(${(hue + 130 + (hash >>> 9) % 100) % 360}, 38%, 26%))`;
}

function box(style, children, more) {
  return { type: 'div', props: { style: { display: 'flex', ...style, ...more }, children: Array.isArray(children) ? children.filter(Boolean) : children } };
}

function picture(src, style) {
  return { type: 'img', props: { src, width: style.width, height: style.height, style: { objectFit: 'cover', ...style } } };
}
