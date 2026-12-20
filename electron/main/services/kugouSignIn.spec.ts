import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KugouSignInResult } from "@shared/types/platform/kugou";

const mocks = vi.hoisted(() => ({
  concept: true,
  enabled: true,
  session: { token: "token-1", userid: "10001" } as Record<string, string>,
  records: new Map<string, KugouSignInResult>(),
  request: vi.fn(),
  broadcast: vi.fn(),
}));

vi.mock("electron", () => ({
  app: { getPath: () => "/tmp/splayer-test", on: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
}));
vi.mock("@main/store", () => ({
  store: {
    get: (key: string) => (key === "system.kugouAutoSignInEnabled" ? mocks.enabled : undefined),
  },
}));
vi.mock("@main/apis/kugou/core/config", () => ({
  isKugouConceptMode: () => mocks.concept,
  getKgAppid: () => 3116,
  getKgClientver: () => 11440,
}));
vi.mock("@main/database/sessions", () => ({
  getSessionCookies: () => mocks.session,
}));
vi.mock("@main/database/kugouSignIn", () => ({
  getKugouSignInRecord: (userId: string, date: string) =>
    mocks.records.get(`${userId}|${date}`) ?? null,
  saveKugouSignInRecord: (record: KugouSignInResult) => {
    mocks.records.set(`${record.userId}|${record.date}`, record);
  },
}));
vi.mock("@main/apis/kugou/core/request", () => ({
  kgGatewayRequest: mocks.request,
}));
vi.mock("@main/utils/broadcast", () => ({ broadcast: mocks.broadcast }));
vi.mock("@main/utils/logger", () => ({
  coreLog: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { getKugouSignInDate, getKugouSignInStatus, runKugouSignIn } from "./kugouSignIn";

const DATE = getKugouSignInDate();

describe("酷狗概念版自动签到", () => {
  beforeEach(() => {
    mocks.concept = true;
    mocks.enabled = true;
    mocks.session = { token: "token-1", userid: "10001" };
    mocks.records.clear();
    mocks.request.mockReset();
    mocks.broadcast.mockReset();
  });

  it("按北京时间计算签到日期", () => {
    // 2026-12-20 16:30 UTC = 2026-12-21 00:30 北京时间
    expect(getKugouSignInDate(Date.UTC(2026, 11, 20, 16, 30))).toBe("2026-12-21");
    expect(getKugouSignInDate(Date.UTC(2026, 11, 20, 15, 59))).toBe("2026-12-20");
  });

  it("概念版登录后领取每日 VIP 并升级概念版", async () => {
    mocks.request
      .mockResolvedValueOnce({ status: 1, error_code: 0 })
      .mockResolvedValueOnce({ status: 1, error_code: 0 })
      .mockResolvedValueOnce({
        status: 1,
        data: {
          busi_vip: [{ is_vip: 1, busi_type: "concept", vip_end_time: "2026-12-22 00:00:00" }],
        },
      });

    const result = await runKugouSignIn({ reason: "test" });

    expect(result.status).toBe("success");
    expect(result.listen).toBe("success");
    expect(result.upgrade).toBe("success");
    expect(result.vipExpireTime).toBe("2026-12-22 00:00:00");
    expect(mocks.request).toHaveBeenNthCalledWith(
      1,
      "/youth/v1/recharge/receive_vip_listen_song",
      expect.objectContaining({
        method: "POST",
        params: { source_id: 90139, receive_day: DATE },
        allowError: true,
      }),
    );
    expect(mocks.request).toHaveBeenNthCalledWith(
      2,
      "/youth/v1/listen_song/upgrade_vip_reward",
      expect.objectContaining({
        method: "POST",
        params: { kugouid: 10001, ad_type: 1 },
        allowError: true,
      }),
    );
    expect(mocks.records.get(`10001|${DATE}`)?.status).toBe("success");
    expect(mocks.broadcast).toHaveBeenCalledWith("kugou:signInResult", result);
  });

  it("已签到错误码识别为 already，且同日不再重复请求", async () => {
    mocks.request
      .mockResolvedValueOnce({ status: 0, error_code: 131001 })
      .mockResolvedValueOnce({ status: 0, error_code: 131001 })
      .mockResolvedValueOnce({ status: 1, data: { busi_vip: [] } });

    const first = await runKugouSignIn();
    expect(first.status).toBe("already");
    expect(first.listen).toBe("already");
    expect(first.upgrade).toBe("already");

    const second = await runKugouSignIn();
    expect(second).toBe(first);
    expect(mocks.request).toHaveBeenCalledTimes(3);
  });

  it("命中风控时记录 risk 且不继续升级", async () => {
    mocks.request.mockResolvedValueOnce({ status: 0, error_code: 20028, error_msg: "risk" });

    const result = await runKugouSignIn();

    expect(result.status).toBe("risk");
    expect(result.listen).toBe("failed");
    expect(result.upgrade).toBe("skipped");
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("非概念版或未登录时跳过", async () => {
    mocks.concept = false;
    expect((await runKugouSignIn()).status).toBe("skipped");
    expect(mocks.request).not.toHaveBeenCalled();

    mocks.concept = true;
    mocks.session = {};
    expect((await runKugouSignIn()).status).toBe("skipped");
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("状态查询返回当日记录与开关", async () => {
    mocks.request
      .mockResolvedValueOnce({ status: 1, error_code: 0 })
      .mockResolvedValueOnce({ status: 1, error_code: 0 })
      .mockResolvedValueOnce({ status: 1, data: { busi_vip: [] } });
    await runKugouSignIn();

    const status = getKugouSignInStatus();
    expect(status).toMatchObject({
      date: DATE,
      enabled: true,
      concept: true,
      loggedIn: true,
    });
    expect(status.record?.status).toBe("success");
  });
});
