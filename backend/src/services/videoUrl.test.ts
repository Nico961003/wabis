import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedVideoHost, normalizeVideoUrl } from "./videoUrl.js";

afterEach(() => vi.unstubAllGlobals());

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
    const fetchMock = vi.fn(
      async () =>
        new Response(null, {
          status: 301,
          headers: { location: "https://www.tiktok.com/@kary.oly/video/7699694899842518273?_r=1&_t=ZS" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(normalizeVideoUrl("https://vt.tiktok.com/ZSsmwwdwo/")).resolves.toBe(
      "https://www.tiktok.com/@kary.oly/video/7699694899842518273",
    );
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("cleans full TikTok URLs without network calls", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(normalizeVideoUrl("https://www.tiktok.com/@kary.oly/video/123?lang=es")).resolves.toBe(
      "https://www.tiktok.com/@kary.oly/video/123",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps Instagram URLs unchanged", async () => {
    await expect(normalizeVideoUrl("https://www.instagram.com/reel/AbC/")).resolves.toBe(
      "https://www.instagram.com/reel/AbC/",
    );
  });

  it("fails when the short link does not lead to a TikTok video", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 301, headers: { location: "https://evil.com/" } })));
    await expect(normalizeVideoUrl("https://vt.tiktok.com/bad/")).rejects.toThrow();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    await expect(normalizeVideoUrl("https://vt.tiktok.com/missing/")).rejects.toThrow();
  });
});
