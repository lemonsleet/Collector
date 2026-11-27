import { describe, expect, it } from "vitest";

import {
  deriveTitleFromShareText,
  extractUrlFromShareText,
  MAX_SHARE_TITLE_CHARS,
} from "./shareText";

describe("extractUrlFromShareText", () => {
  it("pulls the URL out of the real Bilibili share payload", () => {
    expect(extractUrlFromShareText("字节拿大结果，你拿大红果 https://b23.tv/ToLLZTE")).toBe(
      "https://b23.tv/ToLLZTE",
    );
  });

  it("stops before Chinese punctuation glued to the URL", () => {
    expect(extractUrlFromShareText("看看这个 https://youtu.be/EQqJAc-qcCs。很赞")).toBe(
      "https://youtu.be/EQqJAc-qcCs",
    );
  });

  it("keeps the hash route of the real Chrome share payload", () => {
    expect(extractUrlFromShareText("仪表盘 - 良心云 https://xn--9kqz23b19z.com/#/dashboard")).toBe(
      "https://xn--9kqz23b19z.com/#/dashboard",
    );
  });

  it("accepts scheme-less hosts", () => {
    expect(extractUrlFromShareText("存这个 b23.tv/ToLLZTE")).toBe("b23.tv/ToLLZTE");
    expect(extractUrlFromShareText("www.example.com/a?x=1")).toBe("www.example.com/a?x=1");
  });

  it("returns the first URL when several are present", () => {
    expect(extractUrlFromShareText("https://a.example/1 和 https://b.example/2")).toBe(
      "https://a.example/1",
    );
  });

  it("trims sentence punctuation glued to the end", () => {
    expect(extractUrlFromShareText("see (https://example.com/a), thanks!")).toBe(
      "https://example.com/a",
    );
    expect(extractUrlFromShareText("link https://example.com/a.")).toBe("https://example.com/a");
  });

  it("does not mistake an e-mail address for a URL", () => {
    expect(extractUrlFromShareText("write to user@example.com")).toBeNull();
  });

  it("returns null when there is no URL", () => {
    expect(extractUrlFromShareText("")).toBeNull();
    expect(extractUrlFromShareText("这是一段没有链接的纯文本")).toBeNull();
  });
});

describe("deriveTitleFromShareText", () => {
  it("strips the URL and keeps the Chinese title", () => {
    expect(deriveTitleFromShareText("字节拿大结果，你拿大红果 https://b23.tv/ToLLZTE")).toBe(
      "字节拿大结果，你拿大红果",
    );
  });

  it("removes every URL and collapses whitespace", () => {
    expect(
      deriveTitleFromShareText("  标题\n\n副标题    https://a.example/1 尾巴 https://b.example/2 "),
    ).toBe("标题 副标题 尾巴");
  });

  it("returns null when only a URL remains", () => {
    expect(deriveTitleFromShareText("https://b23.tv/ToLLZTE")).toBeNull();
    expect(deriveTitleFromShareText("  ")).toBeNull();
  });

  it("caps the title at 120 code points", () => {
    const title = deriveTitleFromShareText("标".repeat(200) + " https://b23.tv/ToLLZTE");
    expect(title).not.toBeNull();
    expect(title?.length).toBe(MAX_SHARE_TITLE_CHARS);
    expect(title).toBe("标".repeat(MAX_SHARE_TITLE_CHARS));
  });

  it("keeps the title when the URL is glued to the text", () => {
    expect(deriveTitleFromShareText("标题https://b23.tv/ToLLZTE")).toBe("标题");
  });

  it("does not treat e-mail addresses as removable URLs", () => {
    expect(deriveTitleFromShareText("联系 user@example.com")).toBe("联系 user@example.com");
  });
});
