import { describe, expect, it, vi } from "vitest";
import { getVideoEmbedUrl, isAllowedVideoHost, normalizeVideoUrl } from "./videoUrl";

describe("isAllowedVideoHost", () => {
  it("accepts TikTok and Instagram hosts including short links", () => {
    expect(isAllowedVideoHost("https://vt.tiktok.com/ZSsmwwdwo/")).toBe(true);
    expect(isAllowedVideoHost("https://vm.tiktok.com/ZMabc/")).toBe(true);
    expect(isAllowedVideoHost("https://www.tiktok.com/@a/video/1")).toBe(true);
    expect(isAllowedVideoHost("https://instagram.com/reel/x/")).toBe(true);
  });

  it("rejects other hosts and lookalikes", () => {
    expect(isAllowedVideoHost("https://example.com/video/1")).toBe(false);
    expect(isAllowedVideoHost("https://faketiktok.com/@a/video/1")).toBe(false);
    expect(isAllowedVideoHost("http://www.tiktok.com/@a/video/1")).toBe(false);
  });
});

describe("normalizeVideoUrl", () => {
  it("resolves TikTok short links to the canonical video URL", async () => {
    const resolve = vi.fn(async () => ({
      status: 301,
      location: "https://www.tiktok.com/@kary.oly/video/7699694899842518273?_r=1&_t=ZS",
    }));
    await expect(normalizeVideoUrl("https://vt.tiktok.com/ZSsmwwdwo/", resolve)).resolves.toBe(
      "https://www.tiktok.com/@kary.oly/video/7699694899842518273",
    );
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("cleans full TikTok URLs without network calls", async () => {
    const resolve = vi.fn();
    await expect(normalizeVideoUrl("https://www.tiktok.com/@kary.oly/video/123?lang=es", resolve)).resolves.toBe(
      "https://www.tiktok.com/@kary.oly/video/123",
    );
    expect(resolve).not.toHaveBeenCalled();
  });

  it("keeps Instagram URLs unchanged", async () => {
    await expect(normalizeVideoUrl("https://www.instagram.com/reel/AbC/")).resolves.toBe(
      "https://www.instagram.com/reel/AbC/",
    );
  });

  it("fails when the short link does not lead to a TikTok video", async () => {
    await expect(
      normalizeVideoUrl("https://vt.tiktok.com/bad/", async () => ({ status: 301, location: "https://evil.com/" })),
    ).rejects.toThrow();
    await expect(
      normalizeVideoUrl("https://vt.tiktok.com/missing/", async () => ({ status: 404, location: null })),
    ).rejects.toThrow();
  });
});

describe("getVideoEmbedUrl", () => {
  it("builds embeds for TikTok and Instagram and rejects others", () => {
    expect(getVideoEmbedUrl("https://www.tiktok.com/@a/video/123", false)).toContain("/player/v1/123");
    expect(getVideoEmbedUrl("https://www.instagram.com/reel/AbC/")).toBe("https://www.instagram.com/reel/AbC/embed");
    expect(getVideoEmbedUrl("https://example.com/x")).toBeNull();
  });
});
