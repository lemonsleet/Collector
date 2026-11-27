import { describe, expect, it } from "vitest";

import { createFakeHttp } from "../testing/fakeHttp";
import {
  BILIBILI_QR_TTL_MS,
  bilibiliQrPhaseForCode,
  generateBilibiliQrLogin,
  isBilibiliQrExpired,
  pollBilibiliQrLogin,
  verifyBilibiliLogin,
} from "./bilibili";
import { BilibiliError } from "../bilibili/errors";
import type { BilibiliCredentials } from "../bilibili/cookies";

const QR_KEY = "test-qrcode-key";
const TICKET = {
  qrcodeKey: QR_KEY,
  url: "https://passport.bilibili.com/h5-app/passport/login?qrcode_key=" + QR_KEY,
  issuedAt: 1_700_000_000_000,
};

const CREDENTIALS: BilibiliCredentials = {
  sessData: "sess%2Cvalue",
  biliJct: "jctvalue",
  dedeUserId: "12345",
};

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

async function captureBilibiliError(promise: Promise<unknown>): Promise<BilibiliError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BilibiliError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected BilibiliError");
}

describe("bilibiliQrPhaseForCode", () => {
  it("maps the four documented poll states", () => {
    expect(bilibiliQrPhaseForCode(0)).toBe("confirmed");
    expect(bilibiliQrPhaseForCode(86101)).toBe("waiting");
    expect(bilibiliQrPhaseForCode(86090)).toBe("scanned");
    expect(bilibiliQrPhaseForCode(86038)).toBe("expired");
  });

  it("returns null for an unknown state code instead of guessing", () => {
    expect(bilibiliQrPhaseForCode(123)).toBeNull();
  });
});

describe("generateBilibiliQrLogin", () => {
  it("returns the ticket with the injected clock", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: jsonBody({
        code: 0,
        message: "0",
        data: { url: TICKET.url, qrcode_key: QR_KEY },
      }),
    }));

    const ticket = await generateBilibiliQrLogin(http, { now: () => 42 });

    expect(ticket).toEqual({ qrcodeKey: QR_KEY, url: TICKET.url, issuedAt: 42 });
    expect(http.calls).toEqual([
      "https://passport.bilibili.com/x/passport-login/web/qrcode/generate",
    ]);
  });

  it("fails as payload when the ticket has no url/key", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: jsonBody({ code: 0, message: "0", data: { url: null, qrcode_key: null } }),
    }));

    const error = await captureBilibiliError(generateBilibiliQrLogin(http));
    expect(error.kind).toBe("payload");
  });
});

describe("isBilibiliQrExpired", () => {
  it("expires exactly at the 180 s platform TTL", () => {
    expect(isBilibiliQrExpired(TICKET, TICKET.issuedAt + BILIBILI_QR_TTL_MS - 1)).toBe(false);
    expect(isBilibiliQrExpired(TICKET, TICKET.issuedAt + BILIBILI_QR_TTL_MS)).toBe(true);
  });
});

describe("pollBilibiliQrLogin", () => {
  it.each([
    [86101, "waiting"],
    [86090, "scanned"],
    [86038, "expired"],
  ] as const)("maps poll code %i to %s", async (code, phase) => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: jsonBody({ code: 0, message: "0", data: { code } }),
    }));

    await expect(pollBilibiliQrLogin(http, TICKET)).resolves.toEqual({ phase });
  });

  it("reads credentials from Set-Cookie when the transport exposes it", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      headers: {
        "set-cookie":
          "SESSDATA=sess%2Cvalue; Path=/; Domain=.bilibili.com; " +
          "bili_jct=jctvalue; DedeUserID=12345; DedeUserID__ckMd5=abc",
      },
      body: jsonBody({ code: 0, message: "0", data: { code: 0 } }),
    }));

    await expect(pollBilibiliQrLogin(http, TICKET)).resolves.toEqual({
      phase: "confirmed",
      credentials: CREDENTIALS,
    });
  });

  it("falls back to the poll url parameters and keeps them raw-encoded", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      headers: {},
      body: jsonBody({
        code: 0,
        message: "0",
        data: {
          code: 0,
          url:
            "https://passport.biligame.com/crossDomain?DedeUserID=12345" +
            "&SESSDATA=sess%2Cvalue&bili_jct=jctvalue" +
            "&gourl=https%3A%2F%2Fwww.bilibili.com",
        },
      }),
    }));

    await expect(pollBilibiliQrLogin(http, TICKET)).resolves.toEqual({
      phase: "confirmed",
      credentials: CREDENTIALS,
    });
  });

  it("is a payload error when confirmed but no credential set is present", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: jsonBody({ code: 0, message: "0", data: { code: 0 } }),
    }));

    const error = await captureBilibiliError(pollBilibiliQrLogin(http, TICKET));
    expect(error.kind).toBe("payload");
    // The QR session key must never leak through an error message.
    expect(error.message).not.toContain(QR_KEY);
  });

  it("classifies HTTP 412 and 500", async () => {
    const limited = createFakeHttp(() => ({ status: 412, body: "" }));
    expect((await captureBilibiliError(pollBilibiliQrLogin(limited, TICKET))).kind).toBe(
      "rate_limited",
    );

    const broken = createFakeHttp(() => ({ status: 500, body: "" }));
    expect((await captureBilibiliError(pollBilibiliQrLogin(broken, TICKET))).kind).toBe("http");
  });

  it("classifies a non-JSON body as payload and a transport failure as network", async () => {
    const html = createFakeHttp(() => ({ status: 200, body: "<html>proxy</html>" }));
    expect((await captureBilibiliError(pollBilibiliQrLogin(html, TICKET))).kind).toBe("payload");

    const offline = createFakeHttp(() => {
      throw new Error("socket hang up at https://passport.bilibili.com/secret");
    });
    const error = await captureBilibiliError(pollBilibiliQrLogin(offline, TICKET));
    expect(error.kind).toBe("network");
    expect(error.message).not.toContain(QR_KEY);
    expect(error.message).not.toContain("passport.bilibili.com");
  });
});

describe("verifyBilibiliLogin", () => {
  it("reads isLogin, mid and nickname from nav and sends only the cookie", async () => {
    let sentCookie = "";
    const http = createFakeHttp((_url, init) => {
      sentCookie = init?.headers?.Cookie ?? "";
      return {
        status: 200,
        body: jsonBody({
          code: 0,
          message: "0",
          data: { isLogin: true, mid: 12345, uname: "测试用户" },
        }),
      };
    });

    await expect(verifyBilibiliLogin(http, CREDENTIALS)).resolves.toEqual({
      isLogin: true,
      mid: "12345",
      name: "测试用户",
    });
    expect(sentCookie).toBe("SESSDATA=sess%2Cvalue; bili_jct=jctvalue; DedeUserID=12345");
    expect(http.calls).toEqual(["https://api.bilibili.com/x/web-interface/nav"]);
  });

  it("treats code -101 as logged out, not as an error", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: jsonBody({ code: -101, message: "账号未登录", data: {} }),
    }));

    await expect(verifyBilibiliLogin(http, CREDENTIALS)).resolves.toEqual({
      isLogin: false,
      mid: null,
      name: null,
    });
  });

  it("treats data:null as a lost session", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: jsonBody({ code: 0, message: "0", data: null }),
    }));

    const error = await captureBilibiliError(verifyBilibiliLogin(http, CREDENTIALS));
    expect(error.kind).toBe("unauthorized");
    expect(error.message).not.toContain(CREDENTIALS.sessData);
  });
});
