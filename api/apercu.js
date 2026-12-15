// Image d'aperçu d'un lien de profil (Messages, WhatsApp…) : le dernier Yester flouté en fond, la
// photo de profil et "Répondre à @sam_b". Appelée par la page api/profile.js (og:image).

import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

const GRAPHQL_URL = 'https://graphql-rjdg7gxdea-ez.a.run.app';
const IVORY = '#f4f1ea';

export default async function handler(request) {
  const username = (new URL(request.url).searchParams.get('username') || '').toLowerCase();
  if (!/^[a-z0-9._]{3,20}$/.test(username)) return new Response('Not found', { status: 404 });

  const text = `${/^fr/i.test(request.headers.get('accept-language') || 'fr') ? 'Répondre à' : 'Reply to'} @${username}`;
  const profile = await fetchProfile(username).catch(() => null);
  const [teaser, photo, font] = await Promise.all([
    loadImage(profile?.teaserUrl), loadImage(profile?.profileImageUrl), loadFont(text + username[0].toUpperCase()),
  ]);

  return new ImageResponse(
    box({ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', position: 'relative', background: gradient(username) }, [
      teaser && image(teaser, { position: 'absolute', top: 0, left: 0, width: 1200, height: 630 }),
      box({ position: 'absolute', top: 0, left: 0, width: 1200, height: 630, background: 'rgba(0,0,0,0.42)' }),
      box({ flexDirection: 'column', alignItems: 'center' }, [
        box({ width: 268, height: 268, padding: 10, border: `7px solid ${IVORY}`, borderRadius: 134 }, [
          photo
            ? image(photo, { width: 234, height: 234, borderRadius: 117 })
            : box({ width: 234, height: 234, borderRadius: 117, background: '#262522', alignItems: 'center', justifyContent: 'center', fontSize: 110 }, username[0].toUpperCase()),
        ]),
        box({ marginTop: 40, fontSize: text.length > 24 ? 66 : 80, letterSpacing: -1 }, text),
      ]),
    ], { color: IVORY, fontFamily: font ? 'Nunito' : undefined }),
    {
      width: 1200,
      height: 630,
      fonts: font ? [{ name: 'Nunito', data: font, weight: 900, style: 'normal' }] : undefined,
      headers: {
        // Complète : gardée un jour (l'adresse change avec le Yester). Sinon, vite refaite.
        'cache-control': profile ? 'public, max-age=86400, s-maxage=86400' : 'public, max-age=0, s-maxage=30',
        vary: 'Accept-Language',
      },
    },
  );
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
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return `data:${type};base64,${btoa(binary)}`;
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

function image(src, style) {
  return { type: 'img', props: { src, width: style.width, height: style.height, style: { objectFit: 'cover', ...style } } };
}
