import type { KGModule } from "../core/types";
import type { KGRankItem, KGSong } from "@shared/types/platform/kugou";
import { decodeName, fillCover } from "../core/config";
import { fetchAllPages } from "../core/pagination";
import { kgGatewayRequest } from "../core/request";
import { normalizeKGSong, type KGResourceSong } from "../core/song";

const PAGE_SIZE = 300;

interface RawRankItem {
  rankid?: number | string;
  rankname?: string;
  imgurl?: string;
  intro?: string;
  play_times?: number;
  update_frequency?: string;
  classify?: number;
  rank_cid?: number;
  zone?: string;
}

interface RawRankInfo extends RawRankItem {
  album_img_9?: string;
  bannerurl?: string;
}

interface RawRankSong extends KGResourceSong {
  audio_id?: number;
  album_audio_id?: number;
  songname?: string;
  author_name?: string;
  authors?: Array<{ author_id?: number | string; author_name?: string }>;
  album_id?: number | string;
  album_info?: { album_name?: string; sizable_cover?: string };
  privilege_download?: { privilege?: number };
  deprecated?: {
    pay_type?: number;
    pkg_price?: number;
    price?: number;
    feetype?: number;
  };
}

interface RankListResponse {
  data?: { info?: RawRankItem[] };
}

interface RankInfoResponse {
  data?: RawRankInfo;
}

interface RankAudioResponse {
  data?: { total?: number; songlist?: RawRankSong[] };
}

/**
 * 排行榜条目归一化
 * @param raw - 接口原始条目
 * @returns 排行榜条目
 */
const normalizeRank = (raw: RawRankItem): KGRankItem => ({
  id: String(raw.rankid ?? ""),
  name: decodeName(raw.rankname),
  cover: fillCover(raw.imgurl, 300),
  intro: raw.intro,
  playCount: Number(raw.play_times ?? 0),
  updateFrequency: raw.update_frequency,
  classify: raw.classify,
  rankCid: raw.rank_cid,
  zone: raw.zone,
});

/**
 * 排行榜歌曲适配为公共资源结构
 * @param raw - 排行榜歌曲
 * @returns 统一歌曲
 */
const normalizeRankSong = (raw: RawRankSong): KGSong =>
  normalizeKGSong({
    base: {
      audio_id: raw.audio_id,
      audio_name: raw.songname,
      album_id: raw.album_id,
      album_audio_id: raw.album_audio_id,
      author_name: raw.author_name,
    },
    audio_info: raw.audio_info,
    authors: raw.authors,
    album_info: {
      album_name: raw.album_info?.album_name,
      cover: raw.album_info?.sizable_cover,
    },
    trans_param: raw.trans_param,
    deprecated: raw.deprecated,
    copyright: { privilege: raw.privilege_download?.privilege ?? raw.copyright?.privilege },
  });

/**
 * 排行榜列表
 * @returns 全部榜单
 */
const rankList: KGModule = async () => {
  const response = await kgGatewayRequest<RankListResponse>("/ocean/v6/rank/list", {
    params: { plat: 2, withsong: 0, parentid: 0 },
  });
  const ranks = (response.data?.info ?? [])
    .map(normalizeRank)
    .filter((rank) => rank.id && rank.name);
  return { code: 200, ranks, total: ranks.length };
};

/**
 * 排行榜详情与全部歌曲
 * @param params - id 为 rankid
 * @returns 榜单信息与歌曲列表
 */
const rank: KGModule = async (params) => {
  const id = String(params.id ?? params.rankid ?? "").trim();
  if (!id) return { code: 400, message: "id required" };

  const infoResponse = await kgGatewayRequest<RankInfoResponse>("/ocean/v6/rank/info", {
    params: { rankid: id, with_album_img: 1 },
  });
  const info = infoResponse.data;
  if (!info) throw new Error("KG 排行榜不存在或不可访问");

  const { items, total } = await fetchAllPages(async (page) => {
    const response = await kgGatewayRequest<RankAudioResponse>("/openapi/kmr/v2/rank/audio", {
      method: "POST",
      data: {
        show_portrait_mv: 1,
        show_type_total: 1,
        filter_original_remarks: 1,
        area_code: 1,
        pagesize: PAGE_SIZE,
        rank_cid: info.rank_cid ?? 0,
        type: 1,
        page,
        rank_id: id,
      },
      headers: { "kg-tid": "369" },
    });
    return {
      items: (response.data?.songlist ?? []).map(normalizeRankSong),
      total: response.data?.total,
    };
  }, PAGE_SIZE);

  return {
    code: 200,
    id,
    name: decodeName(info.rankname),
    cover: fillCover(info.imgurl, 300),
    coverOriginal: fillCover(info.imgurl, 480),
    description: info.intro,
    creator: "酷狗音乐",
    updateFrequency: info.update_frequency,
    playCount: Number(info.play_times ?? 0),
    total,
    songs: items,
  };
};

export { rankList };
export default rank;
