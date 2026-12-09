import type { KGModule } from "../core/types";
import type { KGSong } from "@shared/types/platform/kugou";
import { getKgAppid, getKgClientver } from "../core/config";
import { getDeviceMid, signParamsKey } from "../core/crypto";
import { kgGatewayRequest } from "../core/request";
import { normalizeFlatSong, type KGFlatSong } from "../core/song";
import { getSessionCookies } from "@main/database/sessions";

interface PersonalFmResponse {
  data?: {
    song_list?: KGFlatSong[];
    mark_list?: string;
    sync_point?: number;
    cur_mark?: number;
  };
}

/**
 * 私人 FM / 猜你喜欢
 * action=login 取首批，action=play 续推，action=garbage 标记不喜欢
 * @param params - action 与当前曲目上下文
 * @returns 推荐歌曲与同步标记
 */
const personalFm: KGModule = async (params) => {
  const session = getSessionCookies("kugou");
  if (!session.token || !session.userid) throw new Error("KG 未登录，无法获取私人 FM");

  const clienttime = Date.now();
  const action = String(params.action ?? "login");
  const data: Record<string, unknown> = {
    appid: getKgAppid(),
    clienttime,
    mid: getDeviceMid(),
    action,
    recommend_source_locked: 0,
    song_pool_id: Number(params.songPoolId ?? 0) || 0,
    callerid: 0,
    m_type: 1,
    platform: "android",
    area_code: 1,
    remain_songcnt: Number(params.remainSongCount ?? 0) || 0,
    clientver: getKgClientver(),
    is_overplay: params.isOverplay ? 1 : 0,
    mode: String(params.mode ?? "normal"),
    fakem: "ca981cfc583a4c37f28d2d49000013c16a0a",
    key: signParamsKey(clienttime),
    userid: session.userid,
    kguid: session.userid,
    token: session.token,
  };

  if (params.hash) data.hash = String(params.hash);
  if (params.songid) data.songid = Number(params.songid) || 0;
  if (params.playtime) data.playtime = Number(params.playtime) || 0;
  if (params.curMark !== undefined) data.cur_mark = params.curMark;
  if (params.markList !== undefined) data.mark_list = params.markList;

  const response = await kgGatewayRequest<PersonalFmResponse>("/v2/personal_recommend", {
    method: "POST",
    data,
    headers: { "x-router": "persnfm.service.kugou.com" },
  });

  const songs: KGSong[] = (response.data?.song_list ?? [])
    .filter((item) => Boolean(item.hash))
    .map((raw) => normalizeFlatSong(raw, { seconds: true }));

  return {
    code: 200,
    songs,
    markList: response.data?.mark_list ?? "",
    syncPoint: response.data?.sync_point ?? 0,
    curMark: response.data?.cur_mark ?? 0,
  };
};

export default personalFm;
