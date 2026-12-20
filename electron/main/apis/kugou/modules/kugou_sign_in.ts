import type { KGModule } from "../core/types";
import { getKugouSignInStatus, runKugouSignIn } from "@main/services/kugouSignIn";

/** 手动触发酷狗概念版每日签到 */
export const kugouSignIn: KGModule = async (params) =>
  runKugouSignIn({ force: params.force === true, reason: "manual" });

/** 查询当日签到状态 */
export const kugouSignInStatus: KGModule = async () => getKugouSignInStatus();
