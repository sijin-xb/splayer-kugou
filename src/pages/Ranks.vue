<script setup lang="ts">
defineOptions({ name: "Ranks" });

import type { KGRankItem } from "@shared/types/platform/kugou";
import type { CoverItem } from "@/types/artist";
import { fetchKugouRanks } from "@/apis/rank/kugou";
import { useDataStore } from "@/stores/data";
import { kgRankToCoverItem } from "@/utils/format/kugou";
import { formatCompact } from "@/utils/format";
import CoverList from "@/components/list/CoverList.vue";

const { t, locale } = useI18n();
const data = useDataStore();
const router = useRouter();

const ranks = shallowRef<KGRankItem[]>([]);
const loading = ref(false);
const error = ref("");

/** 当前平台是否支持排行榜 */
const supported = computed(() => data.activePlatform === "kugou");

/** 榜单卡片 */
const items = computed<CoverItem[]>(() =>
  ranks.value.map((rank) => {
    const card = kgRankToCoverItem(rank);
    const playCount = rank.playCount
      ? t("ranks.playCount", { count: formatCompact(rank.playCount, locale.value) })
      : "";
    return {
      ...card,
      subtitle: [card.subtitle, playCount].filter(Boolean).join(" · "),
    };
  }),
);

/** 拉取榜单列表 */
const load = async (): Promise<void> => {
  if (!supported.value) {
    ranks.value = [];
    return;
  }
  loading.value = true;
  error.value = "";
  try {
    ranks.value = await fetchKugouRanks();
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
    ranks.value = [];
  } finally {
    loading.value = false;
  }
};

/** 打开榜单详情 */
const openRank = (item: CoverItem): void => {
  router.push({
    name: "collection",
    params: { source: "kugou", type: "rank", id: encodeURIComponent(item.id) },
    query: { name: item.title },
  });
};

onMounted(load);
watch(() => data.activePlatform, load);
</script>

<template>
  <div class="flex flex-col h-full">
    <div class="shrink-0 px-5 pb-2">
      <div class="flex items-baseline gap-4 mt-2 mb-2 min-w-0">
        <h1 class="text-3xl font-bold text-on-surface shrink-0 text-balance">
          {{ t("ranks.title") }}
        </h1>
        <span
          v-if="items.length > 0"
          class="flex items-center gap-1.5 text-sm text-on-surface-variant/50 truncate"
        >
          <IconLucideTrophy class="size-3.5 shrink-0" />
          {{ t("ranks.count", { count: items.length }) }}
        </span>
      </div>
      <p class="text-sm text-on-surface-variant/50">{{ t("ranks.subtitle") }}</p>
    </div>

    <div
      v-if="!supported"
      class="flex flex-1 flex-col items-center justify-center gap-2 text-on-surface-variant/40"
    >
      <IconLucideTrophy class="size-10" />
      <span class="text-sm">{{ t("ranks.unsupported") }}</span>
    </div>
    <div
      v-else-if="loading && items.length === 0"
      class="flex flex-1 items-center justify-center text-sm text-on-surface-variant/50"
    >
      {{ t("common.loading") }}
    </div>
    <div v-else-if="items.length > 0" class="flex-1 min-h-0">
      <CoverList
        :items="items"
        :virtual="true"
        :padding-x="20"
        :padding-top="8"
        :padding-bottom="20"
        @click="openRank"
      />
    </div>
    <div
      v-else
      class="flex flex-1 flex-col items-center justify-center gap-2 text-on-surface-variant/40"
    >
      <IconLucideTrophy class="size-10" />
      <span class="text-sm">{{ error || t("common.noData") }}</span>
    </div>
  </div>
</template>
