import { CapacitorHttp } from "@capacitor/core";
import { ApiError } from "./errors";

export const VIDEO_CAPTURE_COUNT = 5;
const USER_AGENT =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

export interface VideoMedia {
  videoUrl: string | null;
  coverUrl: string | null;
}

const decodeJson = (value: string): string | null => {
  try {
    return JSON.parse(`"${value}"`) as string;
  } catch {
    return null;
  }
};

const firstJsonString = (html: string, key: string): string | null => {
  const match = html.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`));
  return match ? decodeJson(match[1]) : null;
};

export function extractTikTokMedia(html: string): VideoMedia {
  return {
    videoUrl: firstJsonString(html, "playAddr") || firstJsonString(html, "downloadAddr"),
    coverUrl: firstJsonString(html, "originCover") || firstJsonString(html, "cover"),
  };
}

export function extractInstagramMedia(html: string): VideoMedia {
  const image = html.match(/<img[^>]+class="[^"]*EmbeddedMediaImage[^"]*"[^>]+src="([^"]+)"/);
  return {
    videoUrl: firstJsonString(html, "video_url"),
    coverUrl: image ? image[1].replace(/&amp;/g, "&") : firstJsonString(html, "display_url"),
  };
}

const headerValue = (headers: Record<string, string>, name: string): string =>
  headers[Object.keys(headers).find((key) => key.toLowerCase() === name) ?? ""] ?? "";

const cookieHeader = (headers: Record<string, string>): string =>
  [...headerValue(headers, "set-cookie").matchAll(/(?:^|, )([A-Za-z0-9_.-]+=[^;,]*)/g)]
    .map((match) => match[1])
    .join("; ");

const toBytes = (base64: string): Uint8Array => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

async function fetchPage(url: string): Promise<{ html: string; cookies: string }> {
  const response = await CapacitorHttp.get({
    url,
    headers: { "user-agent": USER_AGENT, "accept-language": "es-MX,es;q=0.9,en;q=0.8" },
    connectTimeout: 15_000,
    readTimeout: 20_000,
  });
  if (response.status >= 400) throw new ApiError("VIDEO_PAGE", "No se pudo abrir la página del video.");
  return {
    html: typeof response.data === "string" ? response.data : JSON.stringify(response.data),
    cookies: cookieHeader(response.headers),
  };
}

async function fetchBytes(url: string, referer: string, cookies: string): Promise<Uint8Array> {
  const response = await CapacitorHttp.get({
    url,
    headers: { "user-agent": USER_AGENT, referer, ...(cookies ? { cookie: cookies } : {}) },
    responseType: "blob",
    connectTimeout: 15_000,
    readTimeout: 60_000,
  });
  if (response.status >= 400 || typeof response.data !== "string")
    throw new ApiError("VIDEO_DOWNLOAD", "No se pudo descargar el video.");
  return toBytes(response.data);
}

export function getInstagramEmbedPage(videoUrl: string): string | null {
  const match = new URL(videoUrl).pathname.match(/^\/(?:[^/]+\/)?(reel|reels|p|tv)\/([^/]+)/);
  return match ? `https://www.instagram.com/${match[1] === "reels" ? "reel" : match[1]}/${match[2]}/embed/captioned/` : null;
}

async function locateMedia(videoUrl: string): Promise<{ media: VideoMedia; referer: string; cookies: string }> {
  const host = new URL(videoUrl).hostname.toLowerCase();
  if (host.endsWith("instagram.com")) {
    const page = getInstagramEmbedPage(videoUrl);
    if (!page) throw new ApiError("VIDEO_PAGE", "No se reconoce el enlace de Instagram.");
    const { html, cookies } = await fetchPage(page);
    return { media: extractInstagramMedia(html), referer: "https://www.instagram.com/", cookies };
  }
  const { html, cookies } = await fetchPage(videoUrl);
  return { media: extractTikTokMedia(html), referer: "https://www.tiktok.com/", cookies };
}

const frameName = (index: number) => `captura-video-${index + 1}.jpg`;

function canvasToFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(new File([blob], name, { type: "image/jpeg" })) : reject(new Error("canvas"))),
      "image/jpeg",
      0.92,
    ),
  );
}

async function framesFromVideo(bytes: Uint8Array, count: number): Promise<File[]> {
  const objectUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "video/mp4" }));
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(video);
  const wait = (event: string, ms: number) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), ms);
      video.addEventListener(
        event,
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  try {
    const loaded = wait("loadeddata", 20_000);
    video.src = objectUrl;
    video.load();
    await loaded;
    if (!(video.duration > 0) || !video.videoWidth) throw new Error("sin duración");
    const scale = Math.min(1, 1080 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    const files: File[] = [];
    for (let index = 0; index < count; index++) {
      const seeked = wait("seeked", 8_000);
      video.currentTime = (video.duration * (index + 1)) / (count + 1);
      await seeked;
      await new Promise((resolve) => setTimeout(resolve, 150));
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      files.push(await canvasToFile(canvas, frameName(index)));
    }
    return files;
  } finally {
    video.remove();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function captureVideoFrames(videoUrl: string, count: number): Promise<File[]> {
  const { media, referer, cookies } = await locateMedia(videoUrl);
  if (media.videoUrl) {
    try {
      const frames = await framesFromVideo(await fetchBytes(media.videoUrl, referer, cookies), count);
      if (frames.length) return frames;
    } catch (error) {
      console.error("Captura de video fallida, se usa la portada.", error);
    }
  }
  if (media.coverUrl) {
    const bytes = await fetchBytes(media.coverUrl, referer, cookies);
    const type = bytes[0] === 0x89 ? "image/png" : "image/jpeg";
    return [new File([bytes as BlobPart], type === "image/png" ? "portada.png" : "portada.jpg", { type })];
  }
  throw new ApiError("VIDEO_CAPTURE", "No se pudo obtener el video ni su portada del enlace.");
}
