import type { Track } from "@shared/types/player";
import { useUserStore } from "@/stores/user";
import { useMediaStore } from "@/stores/media";
import { useStatusStore } from "@/stores/status";
import { useSettingsStore } from "@/stores/settings";
import { fetchHeartModeList } from "@/apis/recommend/netease";
import { fetchKugouPersonalFm } from "@/apis/recommend/kugou";
import { toast } from "@/composables/useToast";
import * as player from "@/core/player";

/**
 * 心动模式
 *
 * 网易云以种子歌曲 + 「我喜欢的音乐」歌单调用智能播放接口；
 * 酷狗以种子歌曲调用私人 FM，用相似推荐生成播放队列
 */
export const useHeartMode = () => {
  const { t } = useI18n();
  const user = useUserStore();
  const media = useMediaStore();
  const status = useStatusStore();
  const settings = useSettingsStore();

  /**
   * 取酷狗心动模式的种子歌曲
   * @param seed - 指定种子歌曲
   * @returns 种子歌曲，无可用曲目时返回 null
   */
  const pickKugouSeed = (seed?: Track): Track | null => {
    if (seed?.source === "kugou" && seed.id) return seed;
    const current = media.track;
    if (current?.source === "kugou" && current.id) return current;
    const liked = user.likedPlaylistTracks;
    if (liked.length === 0) return null;
    return liked[Math.floor(Math.random() * liked.length)] ?? null;
  };

  /**
   * 进入酷狗心动模式
   * @param seed - 指定种子歌曲
   * @returns 是否成功进入
   */
  const enterKugouHeartMode = async (seed?: Track): Promise<boolean> => {
    const seedTrack = pickKugouSeed(seed);
    if (!seedTrack) {
      toast.warning(t("player.heartMode.noSeed"));
      return false;
    }
    let tracks = (
      await fetchKugouPersonalFm({
        action: "play",
        hash: seedTrack.id,
        playtime: 0,
        remainSongCount: 0,
      })
    ).songs;
    if (tracks.length === 0) {
      tracks = (await fetchKugouPersonalFm({ action: "login" })).songs;
    }
    if (tracks.length === 0) {
      toast.warning(t("player.heartMode.failed"));
      return false;
    }
    await player.playHeartMode(tracks);
    return true;
  };

  /**
   * 进入心动模式
   * @param seed - 指定种子歌曲；缺省时取当前播放的歌曲，再退而取随机红心歌曲
   */
  const enterHeartMode = async (seed?: Track): Promise<void> => {
    if (status.heartMode) {
      toast.info(t("player.heartMode.already"));
      return;
    }
    if (!user.isLoggedIn) {
      toast.warning(t("player.heartMode.needLogin"));
      return;
    }
    const loading = toast.loading(t("player.heartMode.loading"), { duration: 0 });
    try {
      if (settings.system.system.onlinePlatform === "kugou") {
        const ok = await enterKugouHeartMode(seed);
        if (ok) toast.success(t("player.heartMode.entered"));
        return;
      }
      const playlistId = user.likedPlaylistId;
      const current = media.track;
      const likedIds = [...user.likedSongIds];
      const seedId =
        seed?.id ??
        (current?.source === "netease"
          ? current.id
          : likedIds[Math.floor(Math.random() * likedIds.length)]);
      if (!playlistId || !seedId) {
        toast.warning(t("player.heartMode.noSeed"));
        return;
      }
      const tracks = await fetchHeartModeList(seedId, playlistId);
      if (tracks.length === 0) {
        toast.warning(t("player.heartMode.failed"));
        return;
      }
      await player.playHeartMode(tracks);
      toast.success(t("player.heartMode.entered"));
    } catch (error) {
      console.error("[heartMode] 进入失败:", error);
      toast.warning(t("player.heartMode.failed"));
    } finally {
      loading.close();
    }
  };

  return { enterHeartMode };
};
