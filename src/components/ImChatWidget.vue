<script setup lang="ts">
/**
 * ImChatWidget —— 即时通讯聊天悬浮窗组件
 *
 * 主要功能：
 * 1. 右下角悬浮按钮（显示未读消息总数），点击展开聊天面板；
 * 2. 会话列表 / 组织通讯录切换，支持按名称、最近消息、部门等关键字过滤；
 * 3. 单聊/群聊消息收发（文本、表情、图片、文件），支持回复、撤回、历史分页加载；
 * 4. 通过 WebSocket 实时接收新消息、撤回、会话变更、对方“正在输入”等事件；
 * 5. 群聊管理（创建群聊、邀请/移除成员、修改群名、退出群聊）与会话设置（置顶、免打扰）；
 * 6. 聊天记录全局搜索与消息中附件的在线预览/下载。
 *
 * Props：
 *   - currentUser: 当前登录用户对象（至少包含 id、nickname 等字段）。
 * Emits：
 *   - unread(value: number): 未读消息总数变化时通知父组件。
 * 暴露方法（defineExpose）：
 *   - open(): 打开聊天面板；close(): 关闭聊天面板。
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
// Element Plus 的消息提示（ElMessage）与确认/输入弹框（ElMessageBox）
import { ElMessage, ElMessageBox } from "element-plus";
// Element Plus 图标组件（返回、铃铛、聊天、加号、关闭、删除、文件、文件夹、更多、图片、发送、搜索、设置、置顶、用户等）
import {
  ArrowLeft,
  Bell,
  ChatDotRound,
  CirclePlus,
  Close,
  Delete,
  Files,
  FolderOpened,
  MoreFilled,
  Picture,
  Plus,
  Promotion,
  Search,
  Setting,
  Top,
  User,
  UserFilled,
} from "@element-plus/icons-vue";
// 项目封装的 http 请求实例（自动携带登录 token、统一处理错误等）
import http from "../api";
// 通用文件预览弹窗，用于预览聊天中发送的图片/文件
import UniversalFilePreview from "./UniversalFilePreview.vue";

// 父组件传入的当前登录用户信息
const props = defineProps<{ currentUser: any }>();
// 向父组件上报未读消息总数变化
const emit = defineEmits<{ (event: "unread", value: number): void }>();
// 聊天面板是否展开；view 控制左侧栏显示“消息”还是“通讯录”；loading 为面板数据加载态
const opened = ref(false),
  view = ref<"chat" | "contacts">("chat"),
  loading = ref(false);
// 会话列表、可聊天用户、当前会话消息、当前群成员
const conversations = ref<any[]>([]),
  users = ref<any[]>([]),
  messages = ref<any[]>([]),
  members = ref<any[]>([]);
// 当前选中的会话、输入框文本、会话搜索关键字、通讯录搜索关键字、消息区滚动容器引用
const current = ref<any>(),
  input = ref(""),
  searchText = ref(""),
  userKeyword = ref(""),
  scrollRef = ref<any>();
// 隐藏的图片/文件选择 input，用于触发上传
const fileInput = ref<HTMLInputElement>(),
  imageInput = ref<HTMLInputElement>();
// 右侧“会话详情”面板是否展开、创建/邀请群成员弹框、是否邀请模式、聊天记录搜索弹框与搜索结果/关键字
const showInfo = ref(false),
  groupDialog = ref(false),
  inviteMode = ref(false),
  searchDialog = ref(false),
  searchResults = ref<any[]>([]),
  searchKeyword = ref("");
// 群聊表单（群名 + 已选成员 id）、正在回复的消息、对方正在输入的用户昵称
const groupForm = ref({ name: "", memberIds: [] as number[] }),
  replyTo = ref<any>(),
  typingName = ref("");
// 附件预览弹窗的显示状态与正在预览的消息
const previewVisible = ref(false),
  previewMessage = ref<any>();
// 表情面板中可快速插入的 emoji 列表
const emojis = [
  "😊",
  "😂",
  "👍",
  "🎉",
  "😭",
  "😍",
  "🤔",
  "😎",
  "🙏",
  "❤️",
  "👏",
  "😄",
  "😅",
  "👌",
  "💡",
  "🔥",
];
// WebSocket 实例及各定时器：断线重连、心跳 ping、“正在输入”提示清除；lastTyping 记录上次发送输入状态的时间用于节流
let ws: WebSocket | undefined,
  reconnectTimer: number | undefined,
  pingTimer: number | undefined,
  typingTimer: number | undefined,
  lastTyping = 0;
// 记录已创建的对象 URL（blob:），组件卸载时统一释放，避免内存泄漏
const objectUrls = new Set<string>();
// 根据搜索关键字过滤会话列表：匹配会话显示名或最近一条消息内容（忽略大小写）
const filteredConversations = computed(() =>
  conversations.value.filter(
    (c) =>
      !searchText.value ||
      String(c.display_name || "")
        .toLowerCase()
        .includes(searchText.value.toLowerCase()) ||
      String(c.last_message_content || "")
        .toLowerCase()
        .includes(searchText.value.toLowerCase())
  )
);
// 汇总所有会话的未读数，用于悬浮按钮角标与通知父组件
const totalUnread = computed(() =>
  conversations.value.reduce((sum, c) => sum + Number(c.unread_count || 0), 0)
);
// 根据关键字过滤通讯录用户：匹配昵称、账号或部门名称
const filteredUsers = computed(() =>
  users.value.filter(
    (u) =>
      !userKeyword.value ||
      `${u.nickname}${u.username}${u.department_name || ""}`
        .toLowerCase()
        .includes(userKeyword.value.toLowerCase())
  )
);
// 当前会话是否为群聊且当前用户是群主（决定能否邀请/移除成员、修改群名）
const isGroupOwner = computed(
  () =>
    current.value?.type === "GROUP" &&
    Number(current.value.owner_id) === Number(props.currentUser?.id)
);
// 创建/邀请群成员弹框的可选用户：邀请模式下排除已在群里的成员
const availableGroupUsers = computed(() =>
  inviteMode.value
    ? users.value.filter(
        (user) =>
          !members.value.some((member) => Number(member.id) === Number(user.id))
      )
    : users.value
);
// 是否还有更早的历史消息可加载（上次分页返回数量达到页大小时为 true）
const hasMore = ref(false);

/** 拉取会话列表，更新未读数并同步当前选中会话的最新信息（如未读数、最后消息等） */
async function loadConversations() {
  conversations.value = (await http.get("/im/conversations")) as any[];
  // 会话数据变化后重新汇总未读数并通知父组件
  emit("unread", totalUnread.value);
  // 用最新列表数据刷新当前会话引用，保证标题、已读状态等实时更新
  if (current.value)
    current.value =
      conversations.value.find(
        (c) => Number(c.id) === Number(current.value.id)
      ) || current.value;
}
/** 拉取组织通讯录中的可聊天用户列表 */
async function loadUsers() {
  users.value = (await http.get("/im/users")) as any[];
}
/** 打开聊天面板：并行加载会话与用户，若尚未选中会话则默认选中第一个 */
async function open() {
  opened.value = true;
  // 并行请求，减少等待时间
  await Promise.all([loadConversations(), loadUsers()]);
  // 首次打开时自动进入最近的一个会话
  if (!current.value && conversations.value.length)
    await selectConversation(conversations.value[0]);
}
/** 关闭聊天面板（WebSocket 保持连接，以便继续接收未读消息） */
function close() {
  opened.value = false;
}
// 暴露 open / close 方法给父组件通过模板 ref 调用
defineExpose({ open, close });

/**
 * 切换并加载会话：拉取最近 60 条消息、生成图片 blob 地址、标记已读、加载群成员并滚动到底部
 * @param conversation 目标会话
 */
async function selectConversation(conversation: any) {
  current.value = conversation;
  view.value = "chat";
  showInfo.value = false;
  loading.value = true;
  replyTo.value = undefined;
  try {
    // 获取该会话最近的 60 条消息
    messages.value = (await http.get(
      `/im/conversations/${conversation.id}/messages?size=60`
    )) as any[];
    // 返回满 60 条说明可能还有更早的历史消息
    hasMore.value = messages.value.length === 60;
    await hydrateImages(messages.value);
    await markRead();
    // 群聊需要额外加载成员列表，用于详情面板展示与成员管理
    if (conversation.type === "GROUP")
      members.value = (await http.get(
        `/im/conversations/${conversation.id}/members`
      )) as any[];
    await scrollBottom();
  } finally {
    loading.value = false;
  }
}
/** 与指定用户发起或进入单聊会话 */
async function startDirect(user: any) {
  // 后端会返回已存在或新建的单聊会话 id
  const result: any = await http.post(`/im/conversations/direct/${user.id}`);
  await loadConversations();
  const conversation = conversations.value.find(
    (c) => Number(c.id) === Number(result.id)
  );
  if (conversation) await selectConversation(conversation);
}
/**
 * 打开“创建群聊 / 邀请成员”弹框
 * @param invite 为 true 时表示邀请成员加入当前群，否则为创建新群
 */
function openGroupDialog(invite = false) {
  inviteMode.value = invite;
  // 每次打开都重置表单
  groupForm.value = { name: "", memberIds: [] };
  groupDialog.value = true;
  // 刷新可选用户列表，保证成员信息最新
  loadUsers();
}
/** 提交群聊表单：邀请模式下邀请成员入群，否则创建新群并自动进入该群会话 */
async function submitGroup() {
  if (!groupForm.value.memberIds.length)
    return ElMessage.warning("请选择群成员");
  if (inviteMode.value) {
    // 邀请模式：调用接口把选中用户加入当前群
    await http.post(`/im/conversations/${current.value.id}/members`, {
      userIds: groupForm.value.memberIds,
    });
    groupDialog.value = false;
    // 重新加载群成员与会话列表
    members.value = (await http.get(
      `/im/conversations/${current.value.id}/members`
    )) as any[];
    await loadConversations();
    return ElMessage.success("成员邀请成功");
  }
  if (!groupForm.value.name.trim()) return ElMessage.warning("请填写群聊名称");
  // 创建模式：提交群名和初始成员
  const result: any = await http.post(
    "/im/conversations/groups",
    groupForm.value
  );
  groupDialog.value = false;
  groupForm.value = { name: "", memberIds: [] };
  await loadConversations();
  // 创建成功后直接切换到新群会话
  const conversation = conversations.value.find(
    (c) => Number(c.id) === Number(result.id)
  );
  if (conversation) await selectConversation(conversation);
}
/** 向上加载更早的历史消息（以当前最早消息 id 作为游标，每页 40 条） */
async function loadOlder() {
  if (!current.value || !messages.value.length) return;
  const older = (await http.get(
    `/im/conversations/${current.value.id}/messages?size=40&beforeId=${messages.value[0].id}`
  )) as any[];
  await hydrateImages(older);
  // 历史消息插入到列表头部
  messages.value.unshift(...older);
  hasMore.value = older.length === 40;
}
/** 发送文本消息（可携带回复目标），发送成功后追加到消息列表并滚动到底部 */
async function send() {
  const text = input.value.trim();
  if (!text || !current.value) return;
  // 先清空输入框，避免重复提交
  input.value = "";
  const result: any = await http.post(
    `/im/conversations/${current.value.id}/messages`,
    { content: text, replyToId: replyTo.value?.id || null }
  );
  replyTo.value = undefined;
  // 把服务端返回的消息直接追加到当前列表
  appendMessage(result);
  await loadConversations();
  await scrollBottom();
}
/** 触发隐藏的文件选择器：kind 为 image 选择图片，为 file 选择任意文件 */
function chooseFile(kind: "image" | "file") {
  (kind === "image" ? imageInput.value : fileInput.value)?.click();
}
/** 处理文件选择后的上传：以 FormData 提交到当前会话，上传期间显示“正在发送”提示 */
async function uploadFile(event: Event) {
  const target = event.target as HTMLInputElement,
    file = target.files?.[0];
  if (!file || !current.value) return;
  const data = new FormData();
  data.append("file", file);
  // 上传中常驻的提示条，duration 为 0 表示不自动关闭
  const pending = ElMessage({
    message: `正在发送 ${file.name}`,
    type: "info",
    duration: 0,
  });
  try {
    const result: any = await http.post(
      `/im/conversations/${current.value.id}/files`,
      data
    );
    await hydrateImages([result]);
    appendMessage(result);
    await loadConversations();
    await scrollBottom();
  } finally {
    // 无论成功失败都关闭提示并重置 input，使同一文件可再次选择
    pending.close();
    target.value = "";
  }
}
/** 把新消息追加到当前会话消息列表（忽略非当前会话的消息以及已存在的重复消息） */
function appendMessage(message: any) {
  if (
    Number(message.conversation_id) !== Number(current.value?.id) ||
    messages.value.some((m) => Number(m.id) === Number(message.id))
  )
    return;
  messages.value.push(message);
}
/** 将当前会话标记为已读：请求后端清零未读数，并同步本地会话与父组件未读总数 */
async function markRead() {
  if (!current.value) return;
  await http.put(`/im/conversations/${current.value.id}/read`);
  // 本地同步清零该会话未读数
  const item = conversations.value.find(
    (c) => Number(c.id) === Number(current.value.id)
  );
  if (item) item.unread_count = 0;
  emit("unread", totalUnread.value);
}
/** 撤回消息：二次确认后调用接口，并把本地消息标记为已撤回（清空内容、写入撤回时间） */
async function recall(message: any) {
  await ElMessageBox.confirm("确定撤回这条消息吗？", "撤回消息", {
    type: "warning",
  });
  await http.delete(`/im/messages/${message.id}`);
  // 本地同步撤回状态，立即展示“撤回了一条消息”
  message.recalled_at = new Date().toISOString();
  message.content = null;
}
/** 切换会话设置（置顶 pinned / 免打扰 muted），成功后重新加载会话列表并给出提示 */
async function toggleSetting(key: "pinned" | "muted") {
  if (!current.value) return;
  const value = !current.value[key];
  await http.put(`/im/conversations/${current.value.id}/settings`, {
    [key]: value,
  });
  current.value[key] = value;
  await loadConversations();
  // 根据开关项与目标状态选择对应的成功提示文案
  ElMessage.success(
    value
      ? key === "pinned"
        ? "已置顶会话"
        : "已开启消息免打扰"
      : key === "pinned"
      ? "已取消置顶"
      : "已关闭免打扰"
  );
}
/** 修改群聊名称（仅群主可见入口）：弹出输入框，校验非空后提交并刷新会话列表 */
async function renameGroup() {
  const result = await ElMessageBox.prompt("请输入新的群聊名称", "修改群名", {
    inputValue: current.value.display_name,
    inputPattern: /\S+/,
    inputErrorMessage: "群名不能为空",
  });
  await http.put(`/im/conversations/${current.value.id}/name`, {
    name: result.value,
  });
  await loadConversations();
}
/** 将指定成员移出当前群聊（仅群主可用），确认后调用接口并刷新成员列表 */
async function removeMember(member: any) {
  await ElMessageBox.confirm(
    `确定将“${member.nickname}”移出群聊吗？`,
    "移除成员",
    { type: "warning" }
  );
  await http.delete(
    `/im/conversations/${current.value.id}/members/${member.id}`
  );
  members.value = (await http.get(
    `/im/conversations/${current.value.id}/members`
  )) as any[];
}
/** 退出当前群聊：确认后把当前用户从群成员中移除，并清空当前会话与消息 */
async function leaveGroup() {
  await ElMessageBox.confirm(
    "退出后将不再接收群消息，确定退出吗？",
    "退出群聊",
    { type: "warning" }
  );
  await http.delete(
    `/im/conversations/${current.value.id}/members/${props.currentUser.id}`
  );
  current.value = undefined;
  messages.value = [];
  await loadConversations();
}
/** 按关键字全局搜索聊天记录（仅搜索当前用户参与的会话） */
async function doSearch() {
  if (!searchKeyword.value.trim()) return;
  // 对关键字做 URL 编码，避免特殊字符破坏查询参数
  searchResults.value = (await http.get(
    `/im/messages/search?keyword=${encodeURIComponent(searchKeyword.value)}`
  )) as any[];
}
/** 点击搜索结果后跳转到对应会话（并关闭搜索弹框） */
async function jumpSearch(result: any) {
  searchDialog.value = false;
  const conversation = conversations.value.find(
    (c) => Number(c.id) === Number(result.conversation_id)
  );
  if (conversation) await selectConversation(conversation);
}
/** 输入框输入时向对方发送“正在输入”事件（2.5 秒内最多发送一次，避免频繁请求） */
function onInput() {
  const now = Date.now();
  if (!current.value || now - lastTyping < 2500) return;
  lastTyping = now;
  // 失败静默忽略，不影响正常输入
  http.post(`/im/conversations/${current.value.id}/typing`).catch(() => {});
}
/** 把选中的表情追加到输入框文本末尾 */
function addEmoji(emoji: string) {
  input.value += emoji;
}

/**
 * 为图片类消息批量拉取二进制内容并生成本地 blob URL，供 <img> 直接显示。
 * 因为图片下载接口需要鉴权请求头，无法直接在 img src 中携带 token，所以先 fetch 再转成 blob URL。
 * @param list 待处理的消息数组，处理结果直接写回每条消息的 blobUrl 字段
 */
async function hydrateImages(list: any[]) {
  // 只处理 IMAGE 类型、有 file_id 且尚未生成 blobUrl 的消息
  for (const message of list.filter(
    (m) => m.type === "IMAGE" && m.file_id && !m.blobUrl
  )) {
    try {
      const response = await fetch(
        `/api/im/files/${message.file_id}/download`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("fis_token")}`,
          },
        }
      );
      if (!response.ok) continue;
      const url = URL.createObjectURL(await response.blob());
      // 记录以便组件卸载时统一释放
      objectUrls.add(url);
      message.blobUrl = url;
    } catch {}
  }
}
/** 下载消息附件：带 token 请求文件流，创建临时 <a> 触发浏览器保存，随后释放对象 URL */
async function downloadFile(message: any) {
  const response = await fetch(`/api/im/files/${message.file_id}/download`, {
    headers: { Authorization: `Bearer ${localStorage.getItem("fis_token")}` },
  });
  if (!response.ok) return ElMessage.error("文件下载失败");
  // 生成临时下载链接并模拟点击
  const url = URL.createObjectURL(await response.blob()),
    link = document.createElement("a");
  link.href = url;
  link.download = message.file_name || message.content || "file";
  link.click();
  // 延迟释放，确保浏览器已开始下载
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** 打开附件预览弹窗（点击图片/文件消息时调用） */
function openFilePreview(message: any) {
  previewMessage.value = message;
  previewVisible.value = true;
}
/** 在 DOM 更新后把消息滚动容器滚到最底部 */
function scrollBottom() {
  return nextTick(() => scrollRef.value?.setScrollTop(999999));
}
/** 取名称首字符作为文字头像（空值回退为 "?"） */
function avatarText(value: string) {
  return (value || "?").trim().slice(0, 1);
}
/** 生成会话列表的最近消息摘要：自己发的加“我: ”，群聊他人发的加“发送者: ” */
function preview(conversation: any) {
  const prefix =
    conversation.last_sender_id === props.currentUser?.id
      ? "我: "
      : conversation.type === "GROUP" && conversation.last_sender_name
      ? `${conversation.last_sender_name}: `
      : "";
  return prefix + (conversation.last_message_content || "暂无消息");
}
/** 格式化会话列表时间：当天显示时:分，其他日期显示月/日 */
function formatTime(value: string) {
  if (!value) return "";
  const date = new Date(value),
    now = new Date();
  // 当天消息只显示时间，历史消息显示日期
  if (date.toDateString() === now.toDateString())
    return date.toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  return `${date.getMonth() + 1}/${date.getDate()}`;
}
/** 格式化消息气泡时间：月/日 时:分（24 小时制） */
function messageTime(value: string) {
  return new Date(value).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
/** 将字节数格式化为可读大小（MB / KB） */
function sizeText(size: number) {
  if (!size) return "";
  // 大于 1MB 用 MB 展示，否则向上取整为 KB
  return size > 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(size / 1024)} KB`;
}

/** 建立聊天 WebSocket 连接：附带 token 鉴权，连接成功后定时发送心跳，断线 3 秒后自动重连 */
function connect() {
  const token = localStorage.getItem("fis_token");
  if (!token) return;
  // https 页面使用 wss，http 页面使用 ws
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(
    `${protocol}://${location.host}/ws/chat?token=${encodeURIComponent(token)}`
  );
  // 连接建立：清理待重连定时器并启动 25 秒一次的心跳 ping，保持连接活跃
  ws.onopen = () => {
    window.clearTimeout(reconnectTimer);
    window.clearInterval(pingTimer);
    pingTimer = window.setInterval(
      () => ws?.readyState === WebSocket.OPEN && ws.send("ping"),
      25000
    );
  };
  // 收到服务端推送的事件，按事件类型分别处理
  ws.onmessage = async (event) => {
    let payload: any;
    try {
      payload = JSON.parse(event.data);
    } catch {
      // 非 JSON 数据直接忽略
      return;
    }
    if (payload.event === "MESSAGE") {
      // 新消息：加载图片 blob、追加到当前消息列表并刷新会话列表
      await hydrateImages([payload.data]);
      appendMessage(payload.data);
      await loadConversations();
      // 若新消息属于当前正在查看的会话，标记已读并滚动到底部
      if (Number(payload.conversationId) === Number(current.value?.id)) {
        await markRead();
        await scrollBottom();
      }
    } else if (payload.event === "RECALLED") {
      // 消息被撤回：把本地对应消息标记为已撤回并刷新会话列表
      const found = messages.value.find(
        (m) => Number(m.id) === Number(payload.data.messageId)
      );
      if (found) {
        found.recalled_at = new Date().toISOString();
        found.content = null;
      }
      await loadConversations();
    } else if (payload.event === "CONVERSATION_UPDATED")
      // 会话信息变更（群名、成员、置顶等）：重新拉取会话列表
      await loadConversations();
    else if (
      payload.event === "TYPING" &&
      Number(payload.conversationId) === Number(current.value?.id) &&
      Number(payload.data.userId) !== Number(props.currentUser?.id)
    ) {
      // 当前会话中他人正在输入：显示提示，2.5 秒内没有新事件则自动隐藏
      typingName.value = payload.data.name;
      window.clearTimeout(typingTimer);
      typingTimer = window.setTimeout(() => (typingName.value = ""), 2500);
    }
  };
  // 连接关闭：停止心跳并安排 3 秒后重连
  ws.onclose = () => {
    window.clearInterval(pingTimer);
    reconnectTimer = window.setTimeout(connect, 3000);
  };
}
// 未读总数变化时同步通知父组件（例如更新外部导航栏角标）
watch(totalUnread, (value) => emit("unread", value));
// 组件挂载：建立 WebSocket 连接并加载会话列表
onMounted(async () => {
  connect();
  await loadConversations();
});
// 组件卸载：清理所有定时器、主动关闭 WebSocket（先解绑 onclose 避免触发重连）、释放图片 blob URL
onBeforeUnmount(() => {
  window.clearTimeout(reconnectTimer);
  window.clearTimeout(typingTimer);
  window.clearInterval(pingTimer);
  if (ws) {
    ws.onclose = null;
    ws.close();
  }
  objectUrls.forEach(URL.revokeObjectURL);
});
</script>

<template>
  <!-- 悬浮按钮：聊天面板收起时显示，右上角角标为全部会话未读总数（超过 99 显示 99+） -->
  <button v-if="!opened" class="im-fab" aria-label="即时通讯" @click="open">
    <el-icon><ChatDotRound /></el-icon
    ><span v-if="totalUnread">{{
      totalUnread > 99 ? "99+" : totalUnread
    }}</span>
  </button>
  <!-- 聊天面板主体：由悬浮按钮展开，带 im-slide 过渡动画 -->
  <transition name="im-slide">
    <section
      v-if="opened"
      :class="['im-dock', { info: showInfo, 'has-current': !!current }]"
    >
      <!-- 左侧栏：品牌/当前用户、消息与通讯录标签页、搜索框、会话列表或通讯录 -->
      <aside class="im-sidebar">
        <!-- 侧栏头部：当前用户文字头像、当前用户昵称、关闭面板按钮 -->
        <div class="im-brand">
          <div class="im-me-avatar">
            {{ avatarText(currentUser?.nickname) }}<i></i>
          </div>
          <div>
            <b>即时通讯</b><span>{{ currentUser?.nickname }}</span>
          </div>
          <el-button text :icon="Close" aria-label="关闭聊天" @click="close" />
        </div>
        <!-- 标签切换：消息（带未读角标）/ 通讯录 -->
        <div class="im-tabs">
          <button :class="{ active: view === 'chat' }" @click="view = 'chat'">
            <el-badge :value="totalUnread" :hidden="!totalUnread"
              ><el-icon><ChatDotRound /></el-icon></el-badge
            ><span>消息</span></button
          ><button
            :class="{ active: view === 'contacts' }"
            @click="
              view = 'contacts';
              loadUsers();
            "
          >
            <el-icon><User /></el-icon><span>通讯录</span>
          </button>
        </div>
        <!-- 消息视图：搜索框 + 更多操作下拉菜单（发起单聊/创建群聊/搜索聊天记录） -->
        <template v-if="view === 'chat'">
          <div class="im-search">
            <el-input
              v-model="searchText"
              :prefix-icon="Search"
              clearable
              placeholder="搜索聊天好友 / 群组"
            /><el-dropdown trigger="click"
              ><el-button :icon="Plus" circle /><template #dropdown
                ><el-dropdown-menu
                  ><el-dropdown-item
                    :icon="User"
                    @click="
                      view = 'contacts';
                      loadUsers();
                    "
                    >发起单聊</el-dropdown-item
                  ><el-dropdown-item
                    :icon="UserFilled"
                    @click="openGroupDialog(false)"
                    >创建群聊</el-dropdown-item
                  ><el-dropdown-item :icon="Search" @click="searchDialog = true"
                    >搜索聊天记录</el-dropdown-item
                  ></el-dropdown-menu
                ></template
              ></el-dropdown
            >
          </div>
          <!-- 会话列表：无匹配时显示空状态；每项展示头像、在线状态、名称、最近消息、时间、置顶/免打扰图标、未读数 -->
          <el-scrollbar class="im-conversation-scroll"
            ><div v-if="!filteredConversations.length" class="im-empty-list">
              <el-icon><ChatDotRound /></el-icon><span>暂无消息</span
              ><button @click="view = 'contacts'">发起新会话</button>
            </div>
            <button
              v-for="item in filteredConversations"
              :key="item.id"
              :class="[
                'im-conversation-item',
                { active: Number(current?.id) === Number(item.id) },
              ]"
              @click="selectConversation(item)"
            >
              <div :class="['im-avatar', { group: item.type === 'GROUP' }]">
                {{ avatarText(item.display_name)
                }}<i
                  v-if="item.type === 'DIRECT'"
                  :class="{ online: item.online }"
                ></i>
              </div>
              <div class="im-conversation-copy">
                <div>
                  <b>{{ item.display_name || "未命名会话" }}</b
                  ><span
                    ><el-icon v-if="item.muted"><Bell /></el-icon
                    >{{ formatTime(item.last_message_at) }}</span
                  >
                </div>
                <p>{{ preview(item) }}</p>
              </div>
              <el-icon v-if="item.pinned" class="pin-icon"><Top /></el-icon
              ><em v-if="item.unread_count">{{
                item.unread_count > 99 ? "99+" : item.unread_count
              }}</em>
            </button></el-scrollbar
          >
        </template>
        <template v-else
          ><div class="im-search">
            <el-input
              v-model="userKeyword"
              :prefix-icon="Search"
              clearable
              placeholder="搜索姓名、账号或部门"
            /><el-button
              :icon="UserFilled"
              circle
              @click="openGroupDialog(false)"
            />
          </div>
          <!-- 通讯录视图：按姓名/账号/部门过滤的用户列表，点击即可发起单聊 -->
          <el-scrollbar class="im-conversation-scroll"
            ><div class="contact-title">
              组织通讯录 <span>{{ filteredUsers.length }} 人</span>
            </div>
            <button
              v-for="user in filteredUsers"
              :key="user.id"
              class="im-contact-item"
              @click="startDirect(user)"
            >
              <div class="im-avatar">
                {{ avatarText(user.nickname)
                }}<i :class="{ online: user.online }"></i>
              </div>
              <div>
                <b>{{ user.nickname }}</b
                ><span
                  >{{ user.department_name || "未分配部门" }} ·
                  {{ user.username }}</span
                >
              </div>
              <em>{{ user.online ? "在线" : "离线" }}</em></button
            ><el-empty
              v-if="!filteredUsers.length"
              description="未找到可聊天用户"
              :image-size="68" /></el-scrollbar
        ></template>
      </aside>

      <!-- 中间聊天区：已选中会话时显示聊天内容，否则显示欢迎页 -->
      <main v-if="current" class="im-chat-main">
        <!-- 聊天头部：移动端返回按钮、会话名称与状态（对方输入中/在线/群人数）、搜索与详情按钮 -->
        <header class="im-chat-header">
          <el-button
            text
            :icon="ArrowLeft"
            class="im-mobile-back"
            @click="current = undefined"
          />
          <div>
            <b>{{ current.display_name }}</b
            ><span v-if="typingName" class="typing-text"
              >{{ typingName }} 正在输入...</span
            ><span v-else>{{
              current.type === "GROUP"
                ? `${current.member_count || members.length} 人群聊`
                : current.online
                ? "在线"
                : `${current.subtitle || "离线"}`
            }}</span>
          </div>
          <div>
            <el-button
              text
              :icon="Search"
              @click="searchDialog = true"
            /><el-button
              text
              :icon="MoreFilled"
              @click="showInfo = !showInfo"
            />
          </div>
        </header>
        <!-- 消息列表：顶部为加载更早消息入口，中间按时间顺序渲染各类消息 -->
        <el-scrollbar
          ref="scrollRef"
          v-loading="loading"
          class="im-message-scroll"
          ><div class="im-message-list">
            <!-- 历史消息加载提示：还有更多时显示按钮，否则显示“以上是全部消息” -->
            <div class="im-history-tip">
              <button v-if="hasMore" @click="loadOlder">加载更早消息</button
              ><span v-else>— 以上是全部消息 —</span>
            </div>
            <!-- 单条消息：根据是否本人发送切换左右布局；依次处理已撤回/系统消息/普通消息（文本、图片、文件） -->
            <div
              v-for="message in messages"
              :key="message.id"
              :class="[
                'im-message-row',
                { mine: Number(message.sender_id) === Number(currentUser?.id) },
              ]"
            >
              <div class="im-avatar small">
                {{ avatarText(message.sender_name || "系统") }}
              </div>
              <div class="im-message-body">
                <div class="im-message-meta">
                  <span>{{ message.sender_name }}</span
                  ><time>{{ messageTime(message.created_at) }}</time>
                </div>
                <div v-if="message.recalled_at" class="im-recalled">
                  {{
                    Number(message.sender_id) === Number(currentUser?.id)
                      ? "你"
                      : message.sender_name
                  }}撤回了一条消息
                </div>
                <template v-else-if="message.type === 'SYSTEM'"
                  ><div class="im-system-message">
                    {{ message.content }}
                  </div></template
                ><template v-else
                  ><div v-if="message.reply_content" class="im-reply-quote">
                    {{ message.reply_content }}
                  </div>
                  <div v-if="message.type === 'TEXT'" class="im-bubble">
                    {{ message.content }}
                  </div>
                  <button
                    v-else-if="message.type === 'IMAGE'"
                    class="im-image-message"
                    title="点击预览"
                    @click="openFilePreview(message)"
                  >
                    <img
                      v-if="message.blobUrl"
                      :src="message.blobUrl"
                      :alt="message.file_name"
                    /><span v-else>图片加载中...</span></button
                  ><button
                    v-else
                    class="im-file-message"
                    title="点击预览"
                    @click="openFilePreview(message)"
                  >
                    <span
                      ><el-icon><Files /></el-icon
                    ></span>
                    <div>
                      <b>{{ message.file_name || message.content }}</b
                      ><small
                        >{{ sizeText(message.size_bytes) }} · 点击预览</small
                      >
                    </div>
                    <el-icon><FolderOpened /></el-icon></button
                  ><span
                    v-if="
                      Number(message.sender_id) === Number(currentUser?.id) &&
                      Number(message.id) ===
                        Number(messages[messages.length - 1]?.id)
                    "
                    class="im-read-state"
                    >{{ current.read_by_other ? "已读" : "未读" }}</span
                  >
                  <div class="im-message-actions">
                    <button
                      v-if="message.file_id"
                      @click="openFilePreview(message)"
                    >
                      预览</button
                    ><button
                      v-if="message.file_id"
                      @click="downloadFile(message)"
                    >
                      下载</button
                    ><button @click="replyTo = message">回复</button
                    ><button
                      v-if="
                        Number(message.sender_id) === Number(currentUser?.id)
                      "
                      @click="recall(message)"
                    >
                      撤回
                    </button>
                  </div></template
                >
              </div>
            </div>
          </div></el-scrollbar
        >
        <!-- 输入区：回复引用条、表情/图片/文件工具栏、多行文本框、字数与发送按钮、隐藏的文件选择器 -->
        <footer class="im-composer">
          <div v-if="replyTo" class="im-replying">
            <span
              >回复 {{ replyTo.sender_name }}：{{
                replyTo.content || replyTo.file_name
              }}</span
            ><el-button text :icon="Close" @click="replyTo = undefined" />
          </div>
          <div class="im-composer-tools">
            <el-popover placement="top-start" trigger="click" width="250"
              ><div class="emoji-grid">
                <button
                  v-for="emoji in emojis"
                  :key="emoji"
                  @click="addEmoji(emoji)"
                >
                  {{ emoji }}
                </button>
              </div>
              <template #reference
                ><el-button text class="emoji-button">😊</el-button></template
              ></el-popover
            ><el-button
              text
              :icon="Picture"
              title="发送图片"
              @click="chooseFile('image')"
            /><el-button
              text
              :icon="FolderOpened"
              title="发送文件"
              @click="chooseFile('file')"
            /><span>Enter 发送，Shift + Enter 换行</span>
          </div>
          <el-input
            v-model="input"
            type="textarea"
            resize="none"
            :rows="3"
            maxlength="4000"
            placeholder="请输入消息..."
            @input="onInput"
            @keydown.enter.exact.prevent="send"
          />
          <div class="im-send-row">
            <span>{{ input.length }}/4000</span
            ><el-button
              type="primary"
              :icon="Promotion"
              :disabled="!input.trim()"
              @click="send"
              >发送</el-button
            >
          </div>
          <input
            ref="imageInput"
            hidden
            type="file"
            accept="image/*"
            @change="uploadFile"
          /><input ref="fileInput" hidden type="file" @change="uploadFile" />
        </footer>
      </main>
      <main v-else class="im-welcome">
        <!-- 未选中任何会话时的欢迎页：引导用户前往通讯录发起新会话 -->
        <div>
          <el-icon><ChatDotRound /></el-icon>
        </div>
        <h3>FinSight 即时通讯</h3>
        <p>选择一个联系人或群聊开始沟通</p>
        <el-button type="primary" :icon="CirclePlus" @click="view = 'contacts'"
          >发起新会话</el-button
        >
      </main>

      <!-- 右侧会话详情面板：会话资料、置顶/免打扰开关、群成员管理与群聊操作 -->
      <aside v-if="showInfo && current" class="im-info-panel">
        <header>
          <b>会话详情</b
          ><el-button text :icon="Close" @click="showInfo = false" />
        </header>
        <div class="im-info-profile">
          <div
            :class="['im-avatar large', { group: current.type === 'GROUP' }]"
          >
            {{ avatarText(current.display_name) }}
          </div>
          <b>{{ current.display_name }}</b
          ><span>{{ current.subtitle }}</span>
        </div>
        <div class="im-setting-row">
          <span><b>置顶聊天</b><small>始终显示在会话列表顶部</small></span
          ><el-switch
            :model-value="current.pinned"
            @change="toggleSetting('pinned')"
          />
        </div>
        <div class="im-setting-row">
          <span><b>消息免打扰</b><small>不显示新消息声音提醒</small></span
          ><el-switch
            :model-value="current.muted"
            @change="toggleSetting('muted')"
          />
        </div>
        <template v-if="current.type === 'GROUP'"
          ><div class="im-members-head">
            <b>群成员（{{ members.length }}）</b
            ><el-button
              v-if="isGroupOwner"
              link
              type="primary"
              @click="openGroupDialog(true)"
              >邀请成员</el-button
            >
          </div>
          <div class="im-member-grid">
            <div v-for="member in members" :key="member.id">
              <div class="im-avatar tiny">
                {{ avatarText(member.nickname) }}
              </div>
              <span>{{ member.nickname }}</span
              ><button
                v-if="isGroupOwner && member.member_role !== 'OWNER'"
                @click="removeMember(member)"
              >
                ×
              </button>
            </div>
          </div>
          <el-button
            v-if="isGroupOwner"
            plain
            class="im-info-action"
            @click="renameGroup"
            >修改群聊名称</el-button
          ><el-button
            v-else
            plain
            type="danger"
            class="im-info-action"
            @click="leaveGroup"
            >退出群聊</el-button
          ></template
        >
      </aside>
    </section>
  </transition>

  <!-- 创建群聊 / 邀请群成员弹框：邀请模式下隐藏群名输入，仅选择成员 -->
  <el-dialog
    v-model="groupDialog"
    :title="inviteMode ? '邀请群成员' : '创建群聊'"
    width="520px"
    ><el-form label-position="top"
      ><el-form-item v-if="!inviteMode" label="群聊名称" required
        ><el-input
          v-model="groupForm.name"
          maxlength="120"
          placeholder="例如：项目交付沟通群" /></el-form-item
      ><el-form-item label="选择群成员" required
        ><el-select
          v-model="groupForm.memberIds"
          multiple
          filterable
          collapse-tags
          style="width: 100%"
          placeholder="请选择群成员"
          ><el-option
            v-for="user in availableGroupUsers"
            :key="user.id"
            :label="`${user.nickname}（${
              user.department_name || user.username
            }）`"
            :value="user.id" /></el-select></el-form-item></el-form
    ><template #footer
      ><el-button @click="groupDialog = false">取消</el-button
      ><el-button type="primary" @click="submitGroup">{{
        inviteMode ? "确定邀请" : "创建群聊"
      }}</el-button></template
    ></el-dialog
  >
  <!-- 聊天记录全局搜索弹框：输入关键字回车或点击搜索，点击结果跳转到对应会话 -->
  <el-dialog v-model="searchDialog" title="搜索聊天记录" width="620px"
    ><div class="im-global-search">
      <el-input
        v-model="searchKeyword"
        :prefix-icon="Search"
        clearable
        placeholder="输入消息内容"
        @keyup.enter="doSearch"
      /><el-button type="primary" @click="doSearch">搜索</el-button>
    </div>
    <el-scrollbar max-height="430px"
      ><button
        v-for="result in searchResults"
        :key="result.id"
        class="im-search-result"
        @click="jumpSearch(result)"
      >
        <div>
          <b>{{ result.sender_name || "系统消息" }}</b
          ><time>{{ messageTime(result.created_at) }}</time>
        </div>
        <p>{{ result.content }}</p></button
      ><el-empty
        v-if="searchKeyword && !searchResults.length"
        description="没有匹配的聊天记录"
        :image-size="72" /></el-scrollbar
  ></el-dialog>
  <!-- 通用文件预览弹窗：根据当前预览消息动态拼接下载地址与 Office 转 PDF 预览地址 -->
  <UniversalFilePreview
    v-model="previewVisible"
    :file="previewMessage"
    :source-url="
      previewMessage ? `/api/im/files/${previewMessage.file_id}/download` : ''
    "
    :office-pdf-url="
      previewMessage
        ? `/api/im/files/${previewMessage.file_id}/preview-pdf`
        : ''
    "
  />
</template>
