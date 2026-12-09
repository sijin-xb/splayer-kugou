import type { KGModule } from "../core/types";
import type { KGArtistItem } from "@shared/types/platform/kugou";
import { decodeName, fillCover } from "../core/config";
import { kgGatewayRequest } from "../core/request";

interface RawSinger {
  singerid?: number | string;
  singername?: string;
  imgurl?: string;
  dycover?: { first_frame_image?: string };
  albumcount?: number;
  songcount?: number;
  fanscount?: number;
}

interface SingerGroup {
  title?: string;
  singer?: RawSinger[];
}

interface SingerListResponse {
  data?: { info?: SingerGroup[] };
}

/**
 * 热门歌手列表
 * 接口按「热门 / A-Z / #」分组返回，首页只取热门分组
 * @param params - hotsize 热门数量
 * @returns 歌手条目
 */
const singerList: KGModule = async (params) => {
  const hotsize = Math.max(1, Number(params.hotsize ?? params.limit ?? 30) || 30);
  const response = await kgGatewayRequest<SingerListResponse>("/ocean/v6/singer/list", {
    params: {
      hotsize,
      musician: 0,
      sextype: Number(params.sextype ?? 0) || 0,
      showtype: 2,
      type: Number(params.type ?? 0) || 0,
    },
  });

  const groups = response.data?.info ?? [];
  const hot = groups.find((group) => group.title === "热门") ?? groups[0];
  const seen = new Set<string>();
  const artists: KGArtistItem[] = [];
  for (const raw of hot?.singer ?? []) {
    const id = String(raw.singerid ?? "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    artists.push({
      id,
      name: decodeName(raw.singername),
      cover: fillCover(raw.imgurl || raw.dycover?.first_frame_image, 300),
      albumCount: raw.albumcount ?? 0,
      songCount: raw.songcount ?? 0,
      fansCount: raw.fanscount,
    });
  }

  return { code: 200, artists, total: artists.length };
};

export default singerList;
