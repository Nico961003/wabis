const TIKTOK_SHORT_HOSTS = ["vt.tiktok.com", "vm.tiktok.com"];
const MAX_REDIRECTS = 5;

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

export async function normalizeVideoUrl(value: string): Promise<string> {
  let url = new URL(value);
  if (!isHost(url.hostname.toLowerCase(), "tiktok.com")) return value;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const canonical = canonicalTikTokUrl(url);
    if (canonical) return canonical;
    if (!TIKTOK_SHORT_HOSTS.includes(url.hostname.toLowerCase()) || hop === MAX_REDIRECTS) break;
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(10_000),
    });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) break;
    url = new URL(location, url);
    if (url.protocol !== "https:" || !isHost(url.hostname.toLowerCase(), "tiktok.com")) break;
  }
  throw new Error("No se pudo obtener el video de TikTok a partir del enlace.");
}
