import type { KGModule } from "../core/types";
import { decodeName } from "../core/config";
import { kgGatewayRequest } from "../core/request";
import { deleteList } from "./playlist_edit";
import { getSessionCookies } from "@main/database/sessions";

interface RawListInfo {
  name?: string;
  listid?: number | string;
  global_collection_id?: string;
  list_create_userid?: number | string;
  is_mine?: number;
}

interface ListInfoResponse {
  data?: RawListInfo[];
}

/**
 * 按全局 ID 取歌单元数据
 * @param globalId - collection_x_x_x_x 形式的全局歌单 ID
 * @returns 歌单元数据，未找到返回 null
 */
const fetchListInfo = async (globalId: string): Promise<RawListInfo | null> => {
  const session = getSessionCookies("kugou");
  const response = await kgGatewayRequest<ListInfoResponse>("/v3/get_list_info", {
    method: "POST",
    headers: { "x-router": "pubsongs.kugou.com" },
    data: {
      data: [{ global_collection_id: globalId }],
      userid: session.userid ?? 0,
      token: session.token ?? "",
    },
  });
  return response.data?.[0] ?? null;
};

/**
 * 收藏 / 取消收藏歌单
 * 收藏走 add_list 的 type=1；取消收藏删除的是当前账号下的副本 listid
 * @param params - globalId、listid 与 action
 * @returns 操作结果
 */
const playlistSubscribe: KGModule = async (params) => {
  const session = getSessionCookies("kugou");
  if (!session.token || !session.userid) throw new Error("KG 未登录，无法收藏歌单");

  const action = String(params.action ?? "add");
  if (action === "del") {
    const listid = Number(params.listid);
    if (!listid) throw new Error("KG 取消收藏缺少歌单 listid");
    return deleteList({ listid });
  }

  const globalId = String(params.globalId ?? "").trim();
  if (!globalId.startsWith("collection_")) throw new Error("KG 收藏歌单缺少全局 ID");
  const info = await fetchListInfo(globalId);
  if (!info) throw new Error("KG 歌单不存在或不可访问");
  if (info.is_mine === 1) return { code: 200 };

  const response = await kgGatewayRequest<{ status?: number; error_code?: number }>(
    "/cloudlist.service/v5/add_list",
    {
      method: "POST",
      data: {
        userid: session.userid,
        token: session.token,
        total_ver: 0,
        name: decodeName(info.name),
        type: 1,
        source: 1,
        is_pri: 0,
        list_create_userid: info.list_create_userid,
        list_create_listid: info.listid,
        list_create_gid: info.global_collection_id,
        from_shupinmv: 0,
      },
    },
  );

  if (response.status !== undefined && response.status !== 1) {
    throw new Error(`KG 收藏歌单失败: code=${response.error_code ?? 0}`);
  }
  return { code: 200 };
};

export default playlistSubscribe;
