<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { ArrowLeft, Bell, ChatDotRound, CirclePlus, Close, Delete, Files, FolderOpened, MoreFilled, Picture, Plus, Promotion, Search, Setting, Top, User, UserFilled } from "@element-plus/icons-vue";
import http from "../api";
import UniversalFilePreview from "./UniversalFilePreview.vue";

const props = defineProps<{ currentUser: any }>();
const emit = defineEmits<{ (event: "unread", value: number): void }>();
const opened = ref(false), view = ref<"chat" | "contacts">("chat"), loading = ref(false);
const conversations = ref<any[]>([]), users = ref<any[]>([]), messages = ref<any[]>([]), members = ref<any[]>([]);
const current = ref<any>(), input = ref(""), searchText = ref(""), userKeyword = ref(""), scrollRef = ref<any>();
const fileInput = ref<HTMLInputElement>(), imageInput = ref<HTMLInputElement>();
const showInfo = ref(false), groupDialog = ref(false), inviteMode = ref(false), searchDialog = ref(false), searchResults = ref<any[]>([]), searchKeyword = ref("");
const groupForm = ref({ name: "", memberIds: [] as number[] }), replyTo = ref<any>(), typingName = ref("");
const previewVisible = ref(false), previewMessage = ref<any>();
const emojis = ["😊", "😂", "👍", "🎉", "😭", "😍", "🤔", "😎", "🙏", "❤️", "👏", "😄", "😅", "👌", "💡", "🔥"];
let ws: WebSocket | undefined, reconnectTimer: number | undefined, pingTimer: number | undefined, typingTimer: number | undefined, lastTyping = 0;
const objectUrls = new Set<string>();
const filteredConversations = computed(() => conversations.value.filter(c => !searchText.value || String(c.display_name || "").toLowerCase().includes(searchText.value.toLowerCase()) || String(c.last_message_content || "").toLowerCase().includes(searchText.value.toLowerCase())));
const totalUnread = computed(() => conversations.value.reduce((sum, c) => sum + Number(c.unread_count || 0), 0));
const filteredUsers = computed(() => users.value.filter(u => !userKeyword.value || `${u.nickname}${u.username}${u.department_name || ""}`.toLowerCase().includes(userKeyword.value.toLowerCase())));
const isGroupOwner = computed(() => current.value?.type === "GROUP" && Number(current.value.owner_id) === Number(props.currentUser?.id));
const availableGroupUsers = computed(() => inviteMode.value ? users.value.filter(user => !members.value.some(member => Number(member.id) === Number(user.id))) : users.value);
const hasMore = ref(false);

async function loadConversations() {
  conversations.value = await http.get("/im/conversations") as any[];
  emit("unread", totalUnread.value);
  if (current.value) current.value = conversations.value.find(c => Number(c.id) === Number(current.value.id)) || current.value;
}
async function loadUsers() { users.value = await http.get("/im/users") as any[]; }
async function open() { opened.value = true; await Promise.all([loadConversations(), loadUsers()]); if (!current.value && conversations.value.length) await selectConversation(conversations.value[0]); }
function close() { opened.value = false; }
defineExpose({ open, close });

async function selectConversation(conversation: any) {
  current.value = conversation; view.value = "chat"; showInfo.value = false; loading.value = true; replyTo.value = undefined;
  try {
    messages.value = await http.get(`/im/conversations/${conversation.id}/messages?size=60`) as any[]; hasMore.value = messages.value.length === 60;
    await hydrateImages(messages.value); await markRead();
    if (conversation.type === "GROUP") members.value = await http.get(`/im/conversations/${conversation.id}/members`) as any[];
    await scrollBottom();
  } finally { loading.value = false; }
}
async function startDirect(user: any) {
  const result: any = await http.post(`/im/conversations/direct/${user.id}`); await loadConversations();
  const conversation = conversations.value.find(c => Number(c.id) === Number(result.id)); if (conversation) await selectConversation(conversation);
}
function openGroupDialog(invite = false) { inviteMode.value = invite; groupForm.value = { name: "", memberIds: [] }; groupDialog.value = true; loadUsers(); }
async function submitGroup() {
  if (!groupForm.value.memberIds.length) return ElMessage.warning("请选择群成员");
  if (inviteMode.value) { await http.post(`/im/conversations/${current.value.id}/members`, { userIds: groupForm.value.memberIds }); groupDialog.value = false; members.value = await http.get(`/im/conversations/${current.value.id}/members`) as any[]; await loadConversations(); return ElMessage.success("成员邀请成功"); }
  if (!groupForm.value.name.trim()) return ElMessage.warning("请填写群聊名称");
  const result: any = await http.post("/im/conversations/groups", groupForm.value); groupDialog.value = false; groupForm.value = { name: "", memberIds: [] }; await loadConversations();
  const conversation = conversations.value.find(c => Number(c.id) === Number(result.id)); if (conversation) await selectConversation(conversation);
}
async function loadOlder() { if (!current.value || !messages.value.length) return; const older = await http.get(`/im/conversations/${current.value.id}/messages?size=40&beforeId=${messages.value[0].id}`) as any[]; await hydrateImages(older); messages.value.unshift(...older); hasMore.value = older.length === 40; }
async function send() {
  const text = input.value.trim(); if (!text || !current.value) return;
  input.value = ""; const result: any = await http.post(`/im/conversations/${current.value.id}/messages`, { content: text, replyToId: replyTo.value?.id || null }); replyTo.value = undefined;
  appendMessage(result); await loadConversations(); await scrollBottom();
}
function chooseFile(kind: "image" | "file") { (kind === "image" ? imageInput.value : fileInput.value)?.click(); }
async function uploadFile(event: Event) {
  const target = event.target as HTMLInputElement, file = target.files?.[0]; if (!file || !current.value) return;
  const data = new FormData(); data.append("file", file); const pending = ElMessage({ message: `正在发送 ${file.name}`, type: "info", duration: 0 });
  try { const result: any = await http.post(`/im/conversations/${current.value.id}/files`, data); await hydrateImages([result]); appendMessage(result); await loadConversations(); await scrollBottom(); }
  finally { pending.close(); target.value = ""; }
}
function appendMessage(message: any) { if (Number(message.conversation_id) !== Number(current.value?.id) || messages.value.some(m => Number(m.id) === Number(message.id))) return; messages.value.push(message); }
async function markRead() { if (!current.value) return; await http.put(`/im/conversations/${current.value.id}/read`); const item = conversations.value.find(c => Number(c.id) === Number(current.value.id)); if (item) item.unread_count = 0; emit("unread", totalUnread.value); }
async function recall(message: any) { await ElMessageBox.confirm("确定撤回这条消息吗？", "撤回消息", { type: "warning" }); await http.delete(`/im/messages/${message.id}`); message.recalled_at = new Date().toISOString(); message.content = null; }
async function toggleSetting(key: "pinned" | "muted") { if (!current.value) return; const value = !current.value[key]; await http.put(`/im/conversations/${current.value.id}/settings`, { [key]: value }); current.value[key] = value; await loadConversations(); ElMessage.success(value ? (key === "pinned" ? "已置顶会话" : "已开启消息免打扰") : (key === "pinned" ? "已取消置顶" : "已关闭免打扰")); }
async function renameGroup() { const result = await ElMessageBox.prompt("请输入新的群聊名称", "修改群名", { inputValue: current.value.display_name, inputPattern: /\S+/, inputErrorMessage: "群名不能为空" }); await http.put(`/im/conversations/${current.value.id}/name`, { name: result.value }); await loadConversations(); }
async function removeMember(member: any) { await ElMessageBox.confirm(`确定将“${member.nickname}”移出群聊吗？`, "移除成员", { type: "warning" }); await http.delete(`/im/conversations/${current.value.id}/members/${member.id}`); members.value = await http.get(`/im/conversations/${current.value.id}/members`) as any[]; }
async function leaveGroup() { await ElMessageBox.confirm("退出后将不再接收群消息，确定退出吗？", "退出群聊", { type: "warning" }); await http.delete(`/im/conversations/${current.value.id}/members/${props.currentUser.id}`); current.value = undefined; messages.value = []; await loadConversations(); }
async function doSearch() { if (!searchKeyword.value.trim()) return; searchResults.value = await http.get(`/im/messages/search?keyword=${encodeURIComponent(searchKeyword.value)}`) as any[]; }
async function jumpSearch(result: any) { searchDialog.value = false; const conversation = conversations.value.find(c => Number(c.id) === Number(result.conversation_id)); if (conversation) await selectConversation(conversation); }
function onInput() { const now = Date.now(); if (!current.value || now - lastTyping < 2500) return; lastTyping = now; http.post(`/im/conversations/${current.value.id}/typing`).catch(() => {}); }
function addEmoji(emoji: string) { input.value += emoji; }

async function hydrateImages(list: any[]) {
  for (const message of list.filter(m => m.type === "IMAGE" && m.file_id && !m.blobUrl)) {
    try { const response = await fetch(`/api/im/files/${message.file_id}/download`, { headers: { Authorization: `Bearer ${localStorage.getItem("fis_token")}` } }); if (!response.ok) continue; const url = URL.createObjectURL(await response.blob()); objectUrls.add(url); message.blobUrl = url; } catch {}
  }
}
async function downloadFile(message: any) { const response = await fetch(`/api/im/files/${message.file_id}/download`, { headers: { Authorization: `Bearer ${localStorage.getItem("fis_token")}` } }); if (!response.ok) return ElMessage.error("文件下载失败"); const url = URL.createObjectURL(await response.blob()), link = document.createElement("a"); link.href = url; link.download = message.file_name || message.content || "file"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function openFilePreview(message:any){previewMessage.value=message;previewVisible.value=true}
function scrollBottom() { return nextTick(() => scrollRef.value?.setScrollTop(999999)); }
function avatarText(value: string) { return (value || "?").trim().slice(0, 1); }
function preview(conversation: any) { const prefix = conversation.last_sender_id === props.currentUser?.id ? "我: " : conversation.type === "GROUP" && conversation.last_sender_name ? `${conversation.last_sender_name}: ` : ""; return prefix + (conversation.last_message_content || "暂无消息"); }
function formatTime(value: string) { if (!value) return ""; const date = new Date(value), now = new Date(); if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }); return `${date.getMonth() + 1}/${date.getDate()}`; }
function messageTime(value: string) { return new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }); }
function sizeText(size: number) { if (!size) return ""; return size > 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(size / 1024)} KB`; }

function connect() {
  const token = localStorage.getItem("fis_token"); if (!token) return; const protocol = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${protocol}://${location.host}/ws/chat?token=${encodeURIComponent(token)}`);
  ws.onopen = () => { window.clearTimeout(reconnectTimer); window.clearInterval(pingTimer); pingTimer = window.setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), 25000); };
  ws.onmessage = async event => { let payload: any; try { payload = JSON.parse(event.data); } catch { return; } if (payload.event === "MESSAGE") { await hydrateImages([payload.data]); appendMessage(payload.data); await loadConversations(); if (Number(payload.conversationId) === Number(current.value?.id)) { await markRead(); await scrollBottom(); } } else if (payload.event === "RECALLED") { const found = messages.value.find(m => Number(m.id) === Number(payload.data.messageId)); if (found) { found.recalled_at = new Date().toISOString(); found.content = null; } await loadConversations(); } else if (payload.event === "CONVERSATION_UPDATED") await loadConversations(); else if (payload.event === "TYPING" && Number(payload.conversationId) === Number(current.value?.id) && Number(payload.data.userId) !== Number(props.currentUser?.id)) { typingName.value = payload.data.name; window.clearTimeout(typingTimer); typingTimer = window.setTimeout(() => typingName.value = "", 2500); } };
  ws.onclose = () => { window.clearInterval(pingTimer); reconnectTimer = window.setTimeout(connect, 3000); };
}
watch(totalUnread, value => emit("unread", value));
onMounted(async () => { connect(); await loadConversations(); });
onBeforeUnmount(() => { window.clearTimeout(reconnectTimer); window.clearTimeout(typingTimer); window.clearInterval(pingTimer); if (ws) { ws.onclose = null; ws.close(); } objectUrls.forEach(URL.revokeObjectURL); });
</script>

<template>
  <button v-if="!opened" class="im-fab" aria-label="即时通讯" @click="open"><el-icon><ChatDotRound /></el-icon><span v-if="totalUnread">{{ totalUnread > 99 ? '99+' : totalUnread }}</span></button>
  <transition name="im-slide">
    <section v-if="opened" :class="['im-dock',{info:showInfo,'has-current':!!current}]">
      <aside class="im-sidebar">
        <div class="im-brand"><div class="im-me-avatar">{{ avatarText(currentUser?.nickname) }}<i></i></div><div><b>即时通讯</b><span>{{ currentUser?.nickname }}</span></div><el-button text :icon="Close" aria-label="关闭聊天" @click="close" /></div>
        <div class="im-tabs"><button :class="{active:view==='chat'}" @click="view='chat'"><el-badge :value="totalUnread" :hidden="!totalUnread"><el-icon><ChatDotRound /></el-icon></el-badge><span>消息</span></button><button :class="{active:view==='contacts'}" @click="view='contacts';loadUsers()"><el-icon><User /></el-icon><span>通讯录</span></button></div>
        <template v-if="view==='chat'">
          <div class="im-search"><el-input v-model="searchText" :prefix-icon="Search" clearable placeholder="搜索聊天好友 / 群组" /><el-dropdown trigger="click"><el-button :icon="Plus" circle /><template #dropdown><el-dropdown-menu><el-dropdown-item :icon="User" @click="view='contacts';loadUsers()">发起单聊</el-dropdown-item><el-dropdown-item :icon="UserFilled" @click="openGroupDialog(false)">创建群聊</el-dropdown-item><el-dropdown-item :icon="Search" @click="searchDialog=true">搜索聊天记录</el-dropdown-item></el-dropdown-menu></template></el-dropdown></div>
          <el-scrollbar class="im-conversation-scroll"><div v-if="!filteredConversations.length" class="im-empty-list"><el-icon><ChatDotRound /></el-icon><span>暂无消息</span><button @click="view='contacts'">发起新会话</button></div><button v-for="item in filteredConversations" :key="item.id" :class="['im-conversation-item',{active:Number(current?.id)===Number(item.id)}]" @click="selectConversation(item)"><div :class="['im-avatar',{group:item.type==='GROUP'}]">{{ avatarText(item.display_name) }}<i v-if="item.type==='DIRECT'" :class="{online:item.online}"></i></div><div class="im-conversation-copy"><div><b>{{ item.display_name || '未命名会话' }}</b><span><el-icon v-if="item.muted"><Bell /></el-icon>{{ formatTime(item.last_message_at) }}</span></div><p>{{ preview(item) }}</p></div><el-icon v-if="item.pinned" class="pin-icon"><Top /></el-icon><em v-if="item.unread_count">{{ item.unread_count > 99 ? '99+' : item.unread_count }}</em></button></el-scrollbar>
        </template>
        <template v-else><div class="im-search"><el-input v-model="userKeyword" :prefix-icon="Search" clearable placeholder="搜索姓名、账号或部门" /><el-button :icon="UserFilled" circle @click="openGroupDialog(false)" /></div><el-scrollbar class="im-conversation-scroll"><div class="contact-title">组织通讯录 <span>{{ filteredUsers.length }} 人</span></div><button v-for="user in filteredUsers" :key="user.id" class="im-contact-item" @click="startDirect(user)"><div class="im-avatar">{{ avatarText(user.nickname) }}<i :class="{online:user.online}"></i></div><div><b>{{ user.nickname }}</b><span>{{ user.department_name || '未分配部门' }} · {{ user.username }}</span></div><em>{{ user.online ? '在线' : '离线' }}</em></button><el-empty v-if="!filteredUsers.length" description="未找到可聊天用户" :image-size="68" /></el-scrollbar></template>
      </aside>

      <main v-if="current" class="im-chat-main">
        <header class="im-chat-header"><el-button text :icon="ArrowLeft" class="im-mobile-back" @click="current=undefined" /><div><b>{{ current.display_name }}</b><span v-if="typingName" class="typing-text">{{ typingName }} 正在输入...</span><span v-else>{{ current.type === 'GROUP' ? `${current.member_count || members.length} 人群聊` : current.online ? '在线' : `${current.subtitle || '离线'}` }}</span></div><div><el-button text :icon="Search" @click="searchDialog=true" /><el-button text :icon="MoreFilled" @click="showInfo=!showInfo" /></div></header>
        <el-scrollbar ref="scrollRef" v-loading="loading" class="im-message-scroll"><div class="im-message-list"><div class="im-history-tip"><button v-if="hasMore" @click="loadOlder">加载更早消息</button><span v-else>— 以上是全部消息 —</span></div><div v-for="message in messages" :key="message.id" :class="['im-message-row',{mine:Number(message.sender_id)===Number(currentUser?.id)}]"><div class="im-avatar small">{{ avatarText(message.sender_name || '系统') }}</div><div class="im-message-body"><div class="im-message-meta"><span>{{ message.sender_name }}</span><time>{{ messageTime(message.created_at) }}</time></div><div v-if="message.recalled_at" class="im-recalled">{{ Number(message.sender_id)===Number(currentUser?.id) ? '你' : message.sender_name }}撤回了一条消息</div><template v-else-if="message.type==='SYSTEM'"><div class="im-system-message">{{ message.content }}</div></template><template v-else><div v-if="message.reply_content" class="im-reply-quote">{{ message.reply_content }}</div><div v-if="message.type==='TEXT'" class="im-bubble">{{ message.content }}</div><button v-else-if="message.type==='IMAGE'" class="im-image-message" title="点击预览" @click="openFilePreview(message)"><img v-if="message.blobUrl" :src="message.blobUrl" :alt="message.file_name" /><span v-else>图片加载中...</span></button><button v-else class="im-file-message" title="点击预览" @click="openFilePreview(message)"><span><el-icon><Files /></el-icon></span><div><b>{{ message.file_name || message.content }}</b><small>{{ sizeText(message.size_bytes) }} · 点击预览</small></div><el-icon><FolderOpened /></el-icon></button><span v-if="Number(message.sender_id)===Number(currentUser?.id)&&Number(message.id)===Number(messages[messages.length-1]?.id)" class="im-read-state">{{ current.read_by_other ? '已读' : '未读' }}</span><div class="im-message-actions"><button v-if="message.file_id" @click="openFilePreview(message)">预览</button><button v-if="message.file_id" @click="downloadFile(message)">下载</button><button @click="replyTo=message">回复</button><button v-if="Number(message.sender_id)===Number(currentUser?.id)" @click="recall(message)">撤回</button></div></template></div></div></div></el-scrollbar>
        <footer class="im-composer"><div v-if="replyTo" class="im-replying"><span>回复 {{ replyTo.sender_name }}：{{ replyTo.content || replyTo.file_name }}</span><el-button text :icon="Close" @click="replyTo=undefined" /></div><div class="im-composer-tools"><el-popover placement="top-start" trigger="click" width="250"><div class="emoji-grid"><button v-for="emoji in emojis" :key="emoji" @click="addEmoji(emoji)">{{ emoji }}</button></div><template #reference><el-button text class="emoji-button">😊</el-button></template></el-popover><el-button text :icon="Picture" title="发送图片" @click="chooseFile('image')" /><el-button text :icon="FolderOpened" title="发送文件" @click="chooseFile('file')" /><span>Enter 发送，Shift + Enter 换行</span></div><el-input v-model="input" type="textarea" resize="none" :rows="3" maxlength="4000" placeholder="请输入消息..." @input="onInput" @keydown.enter.exact.prevent="send" /><div class="im-send-row"><span>{{ input.length }}/4000</span><el-button type="primary" :icon="Promotion" :disabled="!input.trim()" @click="send">发送</el-button></div><input ref="imageInput" hidden type="file" accept="image/*" @change="uploadFile" /><input ref="fileInput" hidden type="file" @change="uploadFile" /></footer>
      </main>
      <main v-else class="im-welcome"><div><el-icon><ChatDotRound /></el-icon></div><h3>FinSight 即时通讯</h3><p>选择一个联系人或群聊开始沟通</p><el-button type="primary" :icon="CirclePlus" @click="view='contacts'">发起新会话</el-button></main>

      <aside v-if="showInfo&&current" class="im-info-panel"><header><b>会话详情</b><el-button text :icon="Close" @click="showInfo=false" /></header><div class="im-info-profile"><div :class="['im-avatar large',{group:current.type==='GROUP'}]">{{ avatarText(current.display_name) }}</div><b>{{ current.display_name }}</b><span>{{ current.subtitle }}</span></div><div class="im-setting-row"><span><b>置顶聊天</b><small>始终显示在会话列表顶部</small></span><el-switch :model-value="current.pinned" @change="toggleSetting('pinned')" /></div><div class="im-setting-row"><span><b>消息免打扰</b><small>不显示新消息声音提醒</small></span><el-switch :model-value="current.muted" @change="toggleSetting('muted')" /></div><template v-if="current.type==='GROUP'"><div class="im-members-head"><b>群成员（{{ members.length }}）</b><el-button v-if="isGroupOwner" link type="primary" @click="openGroupDialog(true)">邀请成员</el-button></div><div class="im-member-grid"><div v-for="member in members" :key="member.id"><div class="im-avatar tiny">{{ avatarText(member.nickname) }}</div><span>{{ member.nickname }}</span><button v-if="isGroupOwner&&member.member_role!=='OWNER'" @click="removeMember(member)">×</button></div></div><el-button v-if="isGroupOwner" plain class="im-info-action" @click="renameGroup">修改群聊名称</el-button><el-button v-else plain type="danger" class="im-info-action" @click="leaveGroup">退出群聊</el-button></template></aside>
    </section>
  </transition>

  <el-dialog v-model="groupDialog" :title="inviteMode ? '邀请群成员' : '创建群聊'" width="520px"><el-form label-position="top"><el-form-item v-if="!inviteMode" label="群聊名称" required><el-input v-model="groupForm.name" maxlength="120" placeholder="例如：项目交付沟通群" /></el-form-item><el-form-item label="选择群成员" required><el-select v-model="groupForm.memberIds" multiple filterable collapse-tags style="width:100%" placeholder="请选择群成员"><el-option v-for="user in availableGroupUsers" :key="user.id" :label="`${user.nickname}（${user.department_name || user.username}）`" :value="user.id" /></el-select></el-form-item></el-form><template #footer><el-button @click="groupDialog=false">取消</el-button><el-button type="primary" @click="submitGroup">{{ inviteMode ? '确定邀请' : '创建群聊' }}</el-button></template></el-dialog>
  <el-dialog v-model="searchDialog" title="搜索聊天记录" width="620px"><div class="im-global-search"><el-input v-model="searchKeyword" :prefix-icon="Search" clearable placeholder="输入消息内容" @keyup.enter="doSearch" /><el-button type="primary" @click="doSearch">搜索</el-button></div><el-scrollbar max-height="430px"><button v-for="result in searchResults" :key="result.id" class="im-search-result" @click="jumpSearch(result)"><div><b>{{ result.sender_name || '系统消息' }}</b><time>{{ messageTime(result.created_at) }}</time></div><p>{{ result.content }}</p></button><el-empty v-if="searchKeyword&&!searchResults.length" description="没有匹配的聊天记录" :image-size="72" /></el-scrollbar></el-dialog>
  <UniversalFilePreview v-model="previewVisible" :file="previewMessage" :source-url="previewMessage?`/api/im/files/${previewMessage.file_id}/download`:''" :office-pdf-url="previewMessage?`/api/im/files/${previewMessage.file_id}/preview-pdf`:''"/>
</template>
