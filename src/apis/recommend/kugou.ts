import type { Track } from "@shared/types/player";
import type { CoverItem } from "@/types/artist";
import type {
  KGAlbumItem,
  KGArtistItem,
  KGPlaylistItem,
  KGSong,
} from "@shared/types/platform/kugou";
import { kugouCall } from "@/apis/kugou";
import {
  kgAlbumToCoverItem,
  kgArtistToCoverItem,
  kgPlaylistToCoverItem,
  kgSongsToTracks,
} from "@/utils/format/kugou";

interface KugouRecommendResponse {
  code?: number;
  songs?: KGSong[];
}

interface KugouSpecialResponse {
  code?: number;
  playlists?: KGPlaylistItem[];
}

interface KugouArtistResponse {
  code?: number;
  artists?: KGArtistItem[];
}

interface KugouAlbumResponse {
  code?: number;
  albums?: KGAlbumItem[];
}

/** 私人 FM 续推上下文 */
export interface KugouPersonalFmOptions {
  action?: "login" | "play" | "garbage";
  hash?: string;
  songid?: number;
  playtime?: number;
  curMark?: number;
  markList?: string;
  remainSongCount?: number;
}

interface KugouPersonalFmResponse {
  code?: number;
  songs?: KGSong[];
  markList?: string;
  curMark?: number;
}

/**
 * 酷狗每日推荐歌曲，需登录
 * @returns 推荐曲目
 */
export const fetchKugouDailySongs = async (): Promise<Track[]> => {
  const response = await kugouCall<KugouRecommendResponse>("everyday_recommend", {});
  return kgSongsToTracks(response?.songs);
};

/**
 * 酷狗广场推荐歌单
 * @returns 歌单封面卡片
 */
export const fetchKugouRecommendPlaylists = async (): Promise<CoverItem[]> => {
  const response = await kugouCall<KugouSpecialResponse>("special_recommend", {
    categoryId: 0,
    page: 1,
    pageSize: 12,
  });
  return (response?.playlists ?? []).map(kgPlaylistToCoverItem);
};

/**
 * 酷狗热门歌手
 * @returns 歌手封面卡片
 */
export const fetchKugouArtists = async (): Promise<CoverItem[]> => {
  const response = await kugouCall<KugouArtistResponse>("singer_list", { hotsize: 12 });
  return (response?.artists ?? []).map(kgArtistToCoverItem);
};

/**
 * 酷狗新碟上架
 * @returns 专辑封面卡片
 */
export const fetchKugouNewAlbums = async (): Promise<CoverItem[]> => {
  // 接口的 pagesize 按分区生效，取 3 条可让四个分区各出 3 张，合并后正好 12 张
  const response = await kugouCall<KugouAlbumResponse>("top_album", {
    page: 1,
    pageSize: 3,
  });
  return (response?.albums ?? []).slice(0, 12).map(kgAlbumToCoverItem);
};

/**
 * 酷狗私人 FM / 猜你喜欢
 * @param options - 动作与当前曲目上下文
 * @returns 推荐曲目与同步标记
 */
export const fetchKugouPersonalFm = async (
  options: KugouPersonalFmOptions = {},
): Promise<{ songs: Track[]; markList: string; curMark: number }> => {
  const response = await kugouCall<KugouPersonalFmResponse>("personal_fm", {
    ...options,
  });
  return {
    songs: kgSongsToTracks(response?.songs),
    markList: response?.markList ?? "",
    curMark: response?.curMark ?? 0,
  };
};
