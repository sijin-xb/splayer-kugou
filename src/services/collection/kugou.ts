import type { CollectionType } from "@/types/collection";
import { fetchKugouAlbum } from "@/apis/album/kugou";
import { fetchKugouPlaylist } from "@/apis/playlist/kugou";
import { fetchKugouRank } from "@/apis/rank/kugou";
import type { LoadCollectionOptions } from "./types";

/**
 * 加载 KG 集合（专辑、歌单或排行榜）
 * @param type - 集合类型
 * @param id - 集合 ID
 * @param options - 加载选项
 */
export const loadKugouCollection = async (
  type: CollectionType,
  id: string,
  options: LoadCollectionOptions,
): Promise<void> => {
  const originalId = decodeURIComponent(id);
  const fallbackName = options.fallbackName ?? originalId;

  if (type === "album") {
    const { album, tracks, description } = await fetchKugouAlbum(originalId, fallbackName);
    if (!options.signal?.aborted) {
      options.onUpdate({
        id: album.id ?? originalId,
        type,
        source: "kugou",
        title: album.name,
        cover: album.cover,
        creator: album.artist,
        description,
        tracks,
        trackCount: album.trackCount ?? tracks.length,
      });
    }
    return;
  }

  if (type === "playlist") {
    const { playlist, tracks } = await fetchKugouPlaylist(originalId, fallbackName);
    if (!options.signal?.aborted) {
      options.onUpdate({
        id: playlist.id ?? originalId,
        type,
        source: "kugou",
        title: playlist.name,
        cover: playlist.cover,
        description: playlist.description,
        creator: playlist.owner,
        globalId: playlist.globalId,
        isMine: playlist.isMine,
        tracks,
        trackCount: playlist.trackCount ?? tracks.length,
      });
    }
    return;
  }

  if (type === "rank") {
    const { rank, tracks } = await fetchKugouRank(originalId, fallbackName);
    if (!options.signal?.aborted) {
      options.onUpdate({
        id: rank.id ?? originalId,
        type,
        source: "kugou",
        title: rank.name,
        cover: rank.cover,
        description: rank.description,
        creator: rank.creator,
        tracks,
        trackCount: rank.trackCount,
      });
    }
    return;
  }

  options.onUpdate(null);
};
