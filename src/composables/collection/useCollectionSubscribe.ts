import type { Ref } from "vue";
import type { Collection } from "@/types/collection";
import { useUserStore } from "@/stores/user";
import { subscribeKugouPlaylist } from "@/apis/playlist/kugou";
import { toast } from "@/composables/useToast";

/**
 * 判断酷狗歌单是否已收藏
 * @param current - 当前歌单合集
 * @param userStore - 用户 store
 * @returns 是否已收藏
 */
const isKugouPlaylistSubscribed = (
  current: Collection,
  userStore: ReturnType<typeof useUserStore>,
) =>
  userStore.subscribedPlaylists.some(
    (playlist) =>
      playlist.id === current.id ||
      (Boolean(current.globalId) && playlist.globalId === current.globalId),
  );

/**
 * 通用收藏 / 取消收藏
 *
 * 当前支持：netease playlist / album、kugou playlist
 */
export const useCollectionSubscribe = (collection: Ref<Collection | null>) => {
  const { t } = useI18n();
  const userStore = useUserStore();
  const busy = ref(false);

  /** 当前是否已收藏 */
  const isSubscribed = computed(() => {
    const current = collection.value;
    if (!current) return false;
    if (current.source === "kugou") {
      return current.type === "playlist" && isKugouPlaylistSubscribed(current, userStore);
    }
    if (current.source !== "netease") return false;
    if (current.type === "playlist") {
      return userStore.subscribedPlaylists.some((item) => item.id === current.id);
    }
    if (current.type === "album") {
      return userStore.albums.some((item) => item.id === current.id);
    }
    return false;
  });

  /** 是否显示收藏按钮：非自建歌单，且不是平台内置歌单 */
  const available = computed(() => {
    const current = collection.value;
    if (!current) return false;
    if (current.source === "kugou") {
      if (current.type !== "playlist" || current.isMine) return false;
      return !userStore.createdPlaylists.some((item) => item.id === current.id);
    }
    if (current.source !== "netease") return false;
    if (current.type === "playlist") {
      return !userStore.createdPlaylists.some((item) => item.id === current.id);
    }
    if (current.type === "album") return true;
    return false;
  });

  /** 切换收藏状态 */
  const toggle = async (): Promise<void> => {
    const current = collection.value;
    if (!current || busy.value || !available.value) return;
    busy.value = true;
    try {
      const next = !isSubscribed.value;
      if (current.source === "kugou") {
        const target = userStore.subscribedPlaylists.find(
          (playlist) =>
            playlist.id === current.id ||
            (Boolean(current.globalId) && playlist.globalId === current.globalId),
        );
        await subscribeKugouPlaylist({
          globalId:
            current.globalId ?? (current.id.startsWith("collection_") ? current.id : undefined),
          listid: target?.id,
          subscribe: next,
        });
        await userStore.loadKugouContent();
      } else if (current.type === "playlist") {
        await userStore.togglePlaylistSubscribe(current.id, next);
      } else if (current.type === "album") {
        await userStore.toggleAlbumSubscribe(current.id, next);
      }
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : t("liked.toast.failed");
      toast.error(message);
    } finally {
      busy.value = false;
    }
  };

  return { available, isSubscribed, busy, toggle };
};
