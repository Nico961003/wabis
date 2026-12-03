import { CapacitorHttp } from "@capacitor/core";

const TIKTOK_SHORT_HOSTS = ["vt.tiktok.com", "vm.tiktok.com"];
const MAX_REDIRECTS = 5;

export type RedirectResolver = (url: URL) => Promise<{ status: number; location: string | null }>;

const nativeResolver: RedirectResolver = async (url) => {
  const response = await CapacitorHttp.get({
    url: url.toString(),
    headers: { "user-agent": "Mozilla/5.0" },
    disableRedirects: true,
    connectTimeout: 10_000,
    readTimeout: 10_000,
  });
  const key = Object.keys(response.headers).find((name) => name.toLowerCase() === "location");
  return { status: response.status, location: key ? response.headers[key] : null };
};

function isHost(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function isAllowedVideoHost(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value);
    const host = hostname.toLowerCase();
    return protocol === "https:" && (isHost(host, "tiktok.com") || isHost(host, "instagram.com"));
  } catch {
    return false;
  }
}

function canonicalTikTokUrl(url: URL): string | null {
  const match = url.pathname.match(/^\/(@[^/]+)\/video\/(\d+)/);
  return isHost(url.hostname.toLowerCase(), "tiktok.com") && match
    ? `https://www.tiktok.com/${match[1]}/video/${match[2]}`
    : null;
}

export async function normalizeVideoUrl(value: string, resolve: RedirectResolver = nativeResolver): Promise<string> {
  let url = new URL(value);
  if (!isHost(url.hostname.toLowerCase(), "tiktok.com")) return value;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const canonical = canonicalTikTokUrl(url);
    if (canonical) return canonical;
    if (!TIKTOK_SHORT_HOSTS.includes(url.hostname.toLowerCase()) || hop === MAX_REDIRECTS) break;
    const { status, location } = await resolve(url);
    if (status < 300 || status >= 400 || !location) break;
    url = new URL(location, url);
    if (url.protocol !== "https:" || !isHost(url.hostname.toLowerCase(), "tiktok.com")) break;
  }
  throw new Error("No se pudo obtener el video de TikTok a partir del enlace.");
}

export function getVideoEmbedUrl(videoUrl: string, loop = true): string | null {
  try {
    const url = new URL(videoUrl);
    const tiktokMatch = url.pathname.match(/\/video\/(\d+)/);
    if (url.hostname.endsWith("tiktok.com") && tiktokMatch?.[1]) {
      return `https://www.tiktok.com/player/v1/${tiktokMatch[1]}?autoplay=1&loop=${loop ? 1 : 0}&controls=1&music_info=1&description=1`;
    }
    if (url.hostname.endsWith("instagram.com")) {
      const instagramMatch = url.pathname.match(/\/(?:reel|p)\/([^/]+)/);
      if (instagramMatch?.[1])
        return `https://www.instagram.com/${url.pathname.split("/")[1]}/${instagramMatch[1]}/embed`;
    }
  } catch {
    return null;
  }
  return null;
}
