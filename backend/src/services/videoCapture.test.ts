import { describe, expect, it } from "vitest";
import { getVideoEmbedUrl } from "./videoCapture.js";

describe("getVideoEmbedUrl", () => {
  it("builds a clean TikTok player URL", () => {
    expect(getVideoEmbedUrl("https://www.tiktok.com/@kary.oly/video/7701168685112692020?lang=es")).toBe(
      "https://www.tiktok.com/player/v1/7701168685112692020?autoplay=1&controls=0&description=0&music_info=0",
    );
  });

  it("builds Instagram reel and post embed URLs", () => {
    expect(getVideoEmbedUrl("https://www.instagram.com/reel/AbC123/")).toBe("https://www.instagram.com/reel/AbC123/embed");
    expect(getVideoEmbedUrl("https://instagram.com/p/XyZ/")).toBe("https://www.instagram.com/p/XyZ/embed");
  });

  it("rejects unsupported links", () => {
    expect(getVideoEmbedUrl("https://www.tiktok.com/@kary.oly")).toBeNull();
    expect(getVideoEmbedUrl("https://example.com/video/123")).toBeNull();
    expect(getVideoEmbedUrl("no-es-url")).toBeNull();
  });
});
