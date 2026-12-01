import { chromium } from "playwright";

export function getVideoEmbedUrl(videoUrl: string): string | null {
  try {
    const url = new URL(videoUrl);
    const tiktokMatch = url.pathname.match(/\/video\/(\d+)/);
    if (url.hostname.endsWith("tiktok.com") && tiktokMatch?.[1]) {
      return `https://www.tiktok.com/player/v1/${tiktokMatch[1]}?autoplay=1&controls=0&description=0&music_info=0`;
    }
    const instagramMatch = url.pathname.match(/^\/(reel|p)\/([^/]+)/);
    if (url.hostname.endsWith("instagram.com") && instagramMatch) {
      return `https://www.instagram.com/${instagramMatch[1]}/${instagramMatch[2]}/embed`;
    }
  } catch {
    return null;
  }
  return null;
}

export async function captureVideoFrames(videoUrl: string, count: number): Promise<Buffer[]> {
  const embedUrl = getVideoEmbedUrl(videoUrl);
  if (!embedUrl) throw new Error("No se reconoce el enlace del video.");
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  try {
    const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
    await page.goto(embedUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const video = page.locator("video").first();
    await video.waitFor({ timeout: 20_000 });
    const duration = await video.evaluate(async (element: HTMLVideoElement) => {
      element.muted = true;
      await element.play().catch(() => undefined);
      for (let attempt = 0; attempt < 40 && !(element.duration > 0 && element.readyState >= 2); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      element.pause();
      return element.duration;
    });
    if (!(duration > 0)) throw new Error("El video no se pudo reproducir.");
    await page.addStyleTag({
      content:
        "body * { visibility: hidden !important; } video { visibility: visible !important; position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; object-fit: cover !important; z-index: 2147483647 !important; }",
    });
    const frames: Buffer[] = [];
    for (let index = 1; index <= count; index++) {
      await video.evaluate(
        (element: HTMLVideoElement, time: number) =>
          new Promise<void>((resolve) => {
            element.addEventListener("seeked", () => resolve(), { once: true });
            element.currentTime = time;
            setTimeout(resolve, 3_000);
          }),
        (duration * index) / (count + 1),
      );
      await page.waitForTimeout(300);
      frames.push(await page.screenshot({ type: "png" }));
    }
    return frames;
  } finally {
    await browser.close();
  }
}
