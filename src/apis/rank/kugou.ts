import type { KGRankItem, KGSong } from "@shared/types/platform/kugou";
import type { Track } from "@shared/types/player";
import { kugouCall } from "@/apis/kugou";
import { kgSongsToTracks } from "@/utils/format/kugou";

interface KugouRankListResponse {
  code?: number;
  ranks?: KGRankItem[];
}

interface KugouRankDetailResponse {
  code?: number;
  message?: string;
  name?: string;
  cover?: string;
  description?: string;
  creator?: string;
  total?: number;
  songs?: KGSong[];
}

/**
 * 酷狗排行榜列表
 * @returns 全部榜单
 */
export const fetchKugouRanks = async (): Promise<KGRankItem[]> => {
  const response = await kugouCall<KugouRankListResponse>("rank_list", {});
  return response?.ranks ?? [];
};

/**
 * 酷狗排行榜详情与全部歌曲
 * @param id - 榜单 rankid
 * @param fallbackName - 兜底名称
 * @returns 榜单元数据与曲目
 */
export const fetchKugouRank = async (
  id: string,
  fallbackName: string,
): Promise<{
  rank: KGRankItem & { trackCount: number; description?: string; creator?: string };
  tracks: Track[];
}> => {
  const body = await kugouCall<KugouRankDetailResponse>("rank", { id });
  if (body.code !== 200) throw new Error(body.message || `KG 排行榜请求失败: ${body.code}`);
  const tracks = kgSongsToTracks(body.songs);
  return {
    rank: {
      id,
      name: body.name || fallbackName,
      cover: body.cover,
      intro: body.description,
      description: body.description,
      creator: body.creator,
      trackCount: body.total ?? tracks.length,
    },
    tracks,
  };
};
