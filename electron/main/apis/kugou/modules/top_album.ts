import type { KGModule } from "../core/types";
import type { KGAlbumItem } from "@shared/types/platform/kugou";
import { decodeName, fillCover } from "../core/config";
import { kgGatewayRequest } from "../core/request";
import { getSessionCookies } from "@main/database/sessions";

interface RawNewAlbum {
  albumid?: number | string;
  albumname?: string;
  singername?: string;
  imgurl?: string;
  songcount?: number;
  publishtime?: string;
  intro?: string;
}

interface NewAlbumResponse {
  data?: {
    chn?: RawNewAlbum[];
    eur?: RawNewAlbum[];
    jpn?: RawNewAlbum[];
    kor?: RawNewAlbum[];
  };
}

/**
 * 新碟上架
 * 接口按华语 / 欧美 / 日韩 / 韩国分区返回，合并后按接口顺序展示
 * @param params - page / pageSize 分页
 * @returns 专辑条目
 */
const topAlbum: KGModule = async (params) => {
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const pageSize = Math.max(1, Number(params.pageSize ?? params.pagesize ?? 30) || 30);
  const response = await kgGatewayRequest<NewAlbumResponse>(
    "/musicadservice/v1/mobile_newalbum_sp",
    {
      method: "POST",
      data: {
        apiver: 1,
        token: getSessionCookies("kugou").token ?? "",
        page,
        pagesize: pageSize,
        withpriv: 1,
      },
    },
  );

  const raw = [
    ...(response.data?.chn ?? []),
    ...(response.data?.eur ?? []),
    ...(response.data?.jpn ?? []),
    ...(response.data?.kor ?? []),
  ];
  const seen = new Set<string>();
  const albums: KGAlbumItem[] = [];
  for (const item of raw) {
    const id = String(item.albumid ?? "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    albums.push({
      id,
      name: decodeName(item.albumname),
      cover: fillCover(item.imgurl, 300),
      artist: decodeName(item.singername),
      trackCount: item.songcount ?? 0,
      publishTime: item.publishtime,
      intro: item.intro,
    });
  }

  return { code: 200, albums, total: albums.length };
};

export default topAlbum;
