/**
 * 酷狗概念版每日签到服务
 *
 * 流程对齐 MoeKoeMusic 的自动领 VIP：
 * 1. POST /youth/v1/recharge/receive_vip_listen_song 领取每日畅听 VIP（source_id=90139）
 * 2. POST /youth/v1/listen_song/upgrade_vip_reward 升级为概念版 VIP（ad_type=1）
 * 3. GET  /v1/get_union_vip 查询概念版 VIP 到期时间
 *
 * 只在概念版登录模式（appid 3116）下执行；以账号 + 北京时间日期去重，
 * 每天成功或已签到后不再重复请求，失败后保留 5 分钟冷却供后续触发重试。
 */

import { store } from "@main/store";
import { getSessionCookies } from "@main/database/sessions";
import { getKugouSignInRecord, saveKugouSignInRecord } from "@main/database/kugouSignIn";
import { isKugouConceptMode } from "@main/apis/kugou/core/config";
import { kgGatewayRequest, type KGRawBody } from "@main/apis/kugou/core/request";
import { broadcast } from "@main/utils/broadcast";
import { coreLog } from "@main/utils/logger";
import type {
  KugouSignInResult,
  KugouSignInStatus,
  KugouSignInStatusInfo,
  KugouSignInStep,
} from "@shared/types/platform/kugou";

/** 同一账号失败后的自动重试冷却时间 */
const RETRY_COOLDOWN_MS = 5 * 60 * 1000;
/** 定时检查间隔：覆盖应用跨天常驻场景 */
const SCHEDULER_INTERVAL_MS = 30 * 60 * 1000;
/** 启动后延迟签到，避开启动期资源竞争 */
const STARTUP_DELAY_MS = 3000;
/** 每日听歌领 VIP 的活动来源 */
const LISTEN_SOURCE_ID = 90139;
/** 已签到 / 今日已领取的业务错误码 */
const ALREADY_CODES = new Set([130012, 131001]);
/** 触发风控的业务错误码 */
const RISK_CODES = new Set([20028]);

const getErrorCode = (body: KGRawBody): number =>
  Number(body.error_code ?? body.errcode ?? body.err_code ?? 0);

const getErrorMessage = (body: KGRawBody): string =>
  String(body.msg || body.errmsg || body.error_msg || body.error || "");

/**
 * 计算酷狗签到使用的北京时间日期
 * @param now - 当前时间戳（毫秒）
 * @returns YYYY-MM-DD
 */
export const getKugouSignInDate = (now = Date.now()): string =>
  new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

interface StepOutcome {
  step: KugouSignInStep;
  risk: boolean;
  error?: string;
}

/**
 * 解释酷狗签到接口响应
 * @param body - 原始响应体
 * @param action - 用于错误信息的动作名
 * @returns 单步结果
 */
const interpretStep = (body: KGRawBody, action: string): StepOutcome => {
  const code = getErrorCode(body);
  if (Number(body.status) === 1 && code === 0) return { step: "success", risk: false };
  if (ALREADY_CODES.has(code)) return { step: "already", risk: false };
  const msg = getErrorMessage(body);
  return {
    step: "failed",
    risk: RISK_CODES.has(code),
    error: `${action}失败: code=${code}${msg ? ` ${msg}` : ""}`,
  };
};

/** 查询概念版 VIP 到期时间（失败不影响签到结果） */
const fetchConceptVipExpiry = async (): Promise<string | undefined> => {
  try {
    const resp = await kgGatewayRequest<{
      data?: {
        busi_vip?: Array<{
          is_vip?: number;
          busi_type?: string;
          vip_end_time?: string;
        }>;
      };
    }>("/v1/get_union_vip", {
      baseURL: "https://kugouvip.kugou.com",
      params: { busi_type: "concept" },
      allowError: true,
    });
    const list = resp.data?.busi_vip ?? [];
    const concept = list.filter((item) => item.busi_type === "concept" && item.is_vip === 1);
    return concept[0]?.vip_end_time ?? list[0]?.vip_end_time;
  } catch (error) {
    coreLog.debug("[kg-signin] 查询 VIP 到期时间失败", error);
    return undefined;
  }
};

/**
 * 执行一次签到（含每日去重）
 * @param options - force 为 true 时忽略冷却时间；已成功/已签到仍直接返回当日记录
 * @returns 签到结果
 */
const performKugouSignIn = async (
  options: { force?: boolean; reason?: string } = {},
): Promise<KugouSignInResult> => {
  const date = getKugouSignInDate();
  const session = getSessionCookies("kugou");
  const userId = session.userid ?? "";
  const base = { date, userId, updatedAt: Date.now() };

  if (!isKugouConceptMode()) {
    return {
      ...base,
      status: "skipped",
      listen: "skipped",
      upgrade: "skipped",
      error: "not-concept",
    };
  }
  if (!session.token || !session.userid) {
    return {
      ...base,
      status: "skipped",
      listen: "skipped",
      upgrade: "skipped",
      error: "not-logged-in",
    };
  }

  let existing: KugouSignInResult | null = null;
  try {
    existing = getKugouSignInRecord(userId, date);
  } catch (error) {
    coreLog.warn("[kg-signin] 读取签到记录失败", error);
  }
  const finished = (record: KugouSignInResult | null): boolean =>
    !!record && ["success", "already", "risk"].includes(record.status);
  if (existing && finished(existing)) return existing;
  if (existing && !options.force && Date.now() - existing.updatedAt < RETRY_COOLDOWN_MS) {
    return existing;
  }

  const reason = options.reason ?? "manual";
  let listen: StepOutcome = { step: "skipped", risk: false };
  let upgrade: StepOutcome = { step: "skipped", risk: false };
  let vipExpireTime: string | undefined;

  try {
    coreLog.info(`[kg-signin] 开始签到 (${reason})`, { date, userId });
    const listenResp = await kgGatewayRequest<KGRawBody>(
      "/youth/v1/recharge/receive_vip_listen_song",
      {
        method: "POST",
        params: { source_id: LISTEN_SOURCE_ID, receive_day: date },
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        allowError: true,
      },
    );
    listen = interpretStep(listenResp, "领取每日 VIP");

    if (listen.step !== "failed") {
      const upgradeResp = await kgGatewayRequest<KGRawBody>(
        "/youth/v1/listen_song/upgrade_vip_reward",
        {
          method: "POST",
          params: { kugouid: Number(session.userid), ad_type: 1 },
          allowError: true,
        },
      );
      upgrade = interpretStep(upgradeResp, "升级概念版 VIP");
    }

    if ([listen.step, upgrade.step].some((step) => step === "success" || step === "already")) {
      vipExpireTime = await fetchConceptVipExpiry();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (listen.step === "skipped") listen = { step: "failed", risk: false, error: message };
    else if (upgrade.step === "skipped") upgrade = { step: "failed", risk: false, error: message };
  }

  const risk = listen.risk || upgrade.risk;
  const steps = [listen.step, upgrade.step];
  let status: KugouSignInStatus;
  if (risk) status = "risk";
  else if (!steps.includes("failed")) {
    status = steps.every((step) => step === "already") ? "already" : "success";
  } else if (steps.every((step) => step === "failed" || step === "skipped")) status = "failed";
  else status = "partial";

  const error = [listen.error, upgrade.error].filter(Boolean).join("; ") || undefined;
  const record: KugouSignInResult = {
    ...base,
    status,
    listen: listen.step,
    upgrade: upgrade.step,
    ...(vipExpireTime ? { vipExpireTime } : {}),
    ...(error ? { error } : {}),
    updatedAt: Date.now(),
  };

  try {
    saveKugouSignInRecord(record);
  } catch (saveError) {
    coreLog.warn("[kg-signin] 保存签到记录失败", saveError);
  }
  broadcast("kugou:signInResult", record);
  coreLog.info(`[kg-signin] 签到结束: ${status}`, record);
  return record;
};

let inflight: Promise<KugouSignInResult> | null = null;

/**
 * 执行一次签到，并合并并发触发
 * @param options - force 为 true 时忽略冷却时间；已成功/已签到仍直接返回当日记录
 * @returns 签到结果
 */
export const runKugouSignIn = (
  options: { force?: boolean; reason?: string } = {},
): Promise<KugouSignInResult> => {
  if (inflight) return inflight;
  const task = performKugouSignIn(options).finally(() => {
    if (inflight === task) inflight = null;
  });
  inflight = task;
  return task;
};

/** 查询当前账号当日的签到状态 */
export const getKugouSignInStatus = (): KugouSignInStatusInfo => {
  const date = getKugouSignInDate();
  const session = getSessionCookies("kugou");
  const loggedIn = Boolean(session.token && session.userid);
  let record: KugouSignInResult | null = null;
  if (loggedIn) {
    try {
      record = getKugouSignInRecord(session.userid, date);
    } catch {
      record = null;
    }
  }
  return {
    date,
    enabled: store.get("system.kugouAutoSignInEnabled"),
    concept: isKugouConceptMode(),
    loggedIn,
    record,
  };
};

/**
 * 触发后台自动签到
 * @param reason - 触发来源（startup / schedule / login / cookie / setting）
 */
export const triggerKugouAutoSignIn = (reason: string): void => {
  if (!store.get("system.kugouAutoSignInEnabled")) return;
  if (!isKugouConceptMode()) return;
  const session = getSessionCookies("kugou");
  if (!session.token || !session.userid) return;
  void runKugouSignIn({ reason }).catch((error) => {
    coreLog.warn(`[kg-signin] 自动签到异常 (${reason})`, error);
  });
};

let schedulerStarted = false;

/** 启动启动后签到与跨天定时检查 */
export const startKugouSignInScheduler = (): void => {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const startupTimer = setTimeout(() => triggerKugouAutoSignIn("startup"), STARTUP_DELAY_MS);
  startupTimer.unref?.();
  const interval = setInterval(() => triggerKugouAutoSignIn("schedule"), SCHEDULER_INTERVAL_MS);
  interval.unref?.();
};
