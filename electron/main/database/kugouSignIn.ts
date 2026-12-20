/**
 * 酷狗概念版每日签到记录存储
 *
 * 表：kugou_sign_in(user_id, date, result JSON, updated_at)
 * 以账号 + 北京时间日期为主键，用于当天去重与界面展示最近一次结果。
 */

import { getDb } from "./index";
import type { KugouSignInResult } from "@shared/types/platform/kugou";

interface SignInRow {
  result: string;
}

/** 读取指定账号在指定日期的签到记录 */
export const getKugouSignInRecord = (userId: string, date: string): KugouSignInResult | null => {
  const row = getDb()
    .prepare("SELECT result FROM kugou_sign_in WHERE user_id = ? AND date = ?")
    .get(userId, date) as SignInRow | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.result) as KugouSignInResult;
  } catch {
    return null;
  }
};

/** 保存指定账号在指定日期的签到记录 */
export const saveKugouSignInRecord = (record: KugouSignInResult): void => {
  getDb()
    .prepare(
      `INSERT INTO kugou_sign_in (user_id, date, result, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, date) DO UPDATE SET
         result = excluded.result,
         updated_at = excluded.updated_at`,
    )
    .run(record.userId, record.date, JSON.stringify(record), record.updatedAt);
};
