import { describe, expect, it } from "vitest";
import { extractInstagramMedia, extractTikTokMedia, getInstagramEmbedPage } from "./videoCapture";

describe("videoCapture", () => {
  it("extrae la URL del video y la portada de TikTok", () => {
    const html = String.raw`{"video":{"cover":"https:\u002F\u002Fp16.tiktokcdn.com\u002Fc.jpg","playAddr":"https:\u002F\u002Fv16.tiktok.com\u002Fvideo\u002F?a=1&bt=2"}}`;
    expect(extractTikTokMedia(html)).toEqual({
      videoUrl: "https://v16.tiktok.com/video/?a=1&bt=2",
      coverUrl: "https://p16.tiktokcdn.com/c.jpg",
    });
  });

  it("extrae media de la página embebida de Instagram", () => {
    const html = String.raw`<img class="EmbeddedMediaImage" alt="x" src="https://cdn.ig.com/a.jpg?x=1&amp;y=2"> {"video_url":"https:\/\/cdn.ig.com\/v.mp4"}`;
    expect(extractInstagramMedia(html)).toEqual({
      videoUrl: "https://cdn.ig.com/v.mp4",
      coverUrl: "https://cdn.ig.com/a.jpg?x=1&y=2",
    });
    expect(extractInstagramMedia("<html></html>")).toEqual({ videoUrl: null, coverUrl: null });
  });

  it("construye la página embebida de Instagram", () => {
    expect(getInstagramEmbedPage("https://www.instagram.com/reel/ABC123/?igsh=1")).toBe(
      "https://www.instagram.com/reel/ABC123/embed/captioned/",
    );
    expect(getInstagramEmbedPage("https://www.instagram.com/user/reel/ABC123/")).toBe(
      "https://www.instagram.com/reel/ABC123/embed/captioned/",
    );
  });
});
