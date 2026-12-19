<script setup lang="ts">
/**
 * ChatView —— AI 聊天页面
 * 三栏布局：左侧会话历史（搜索 / 新建 / 重命名 / 删除）、中间对话区（流式输出、Markdown 渲染、
 * 知识库引用来源）、右侧推理参数（临时模型、Temperature、跳转模型设置）。
 * 核心能力：调用后端 SSE 接口 /api/ai/chat/stream 实时接收模型回答，支持中途停止、挂载知识库与引用展示。
 */
// Vue 组合式 API：计算属性、DOM 更新后回调、生命周期与响应式引用
import { computed, nextTick, onMounted, ref } from "vue";
// Element Plus 的消息提示与弹窗组件（用于重命名、删除确认、错误提示）
import { ElMessage, ElMessageBox } from "element-plus";
// 页面用到的 Element Plus 图标
import {
  ChatDotRound,
  Delete,
  Edit,
  Menu,
  Plus,
  Promotion,
  Search,
  Setting,
  VideoPause,
} from "@element-plus/icons-vue";
// marked：将 Markdown 文本解析为 HTML；DOMPurify：对生成的 HTML 做 XSS 清洗
import { marked } from "marked";
import DOMPurify from "dompurify";
// 项目统一的 HTTP 请求封装（已处理鉴权与错误）
import http from "../api";

// —— 输入与页面状态 ——
// input：输入框内容；loading：是否正在生成回答；temperature：推理温度；model：临时指定模型（留空用后台默认）
// box：消息滚动容器实例（用于滚动到底部）；keyword：历史会话搜索关键词
const input = ref(""),
  loading = ref(false),
  temperature = ref(0.7),
  model = ref(""),
  box = ref<any>(),
  keyword = ref("");
// conversations：会话列表；currentId：当前会话 id；messages：当前会话的消息列表；
// historyOpen：移动端是否展开历史会话面板
const conversations = ref<any[]>([]),
  currentId = ref<number>(),
  messages = ref<any[]>([]),
  historyOpen = ref(false);
// knowledgeBases：可挂载的知识库选项；knowledgeBaseIds：当前选中的知识库 id 列表
const knowledgeBases = ref<any[]>([]),
  knowledgeBaseIds = ref<number[]>([]);
// 当前流式请求的 AbortController，用于点击“停止”时中断 fetch 请求
let controller: AbortController | undefined;
// 根据 currentId 在会话列表中查找当前会话对象（用于展示会话标题）
const currentConversation = computed(() =>
  conversations.value.find(
    (item) => Number(item.id) === Number(currentId.value)
  )
);

/**
 * 将 Markdown 文本渲染为安全的 HTML
 * @param value 原始 Markdown 内容
 * @returns 经 DOMPurify 清洗后的 HTML 字符串（防止 XSS）
 * 说明：gfm 开启表格/删除线等扩展语法，breaks 让单个换行即生效
 */
function markdown(value: string) {
  return DOMPurify.sanitize(
    marked.parse(value || "", { gfm: true, breaks: true }) as string,
    { USE_PROFILES: { html: true } }
  );
}
/**
 * 格式化时间用于展示
 * @param value ISO 时间字符串
 * @returns 当天显示“时:分”，否则显示“月/日”；空值返回空字符串
 */
function formatTime(value: string) {
  if (!value) return "";
  const date = new Date(value),
    today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}
/**
 * 将知识库引用来源按文档聚合，并对页码去重排序
 * @param sources 引用片段数组（含 documentId/documentName/pageNumber 等字段）
 * @returns 分组数组：每项包含 documentName、升序去重的 pages 与对应的 items
 */
function groupedSources(sources: any[]) {
  const groups = new Map<string, any>();
  for (const source of sources || []) {
    const key = String(
      source.documentId || source.documentName || source.fileId
    );
    const group = groups.get(key) || {
      documentName: source.documentName || "知识库文档",
      pages: [],
      items: [],
    };
    if (source.pageNumber && !group.pages.includes(Number(source.pageNumber)))
      group.pages.push(Number(source.pageNumber));
    group.items.push(source);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    pages: group.pages.sort((a: number, b: number) => a - b),
  }));
}
// 加载会话列表（可按关键词搜索）
async function loadConversations() {
  conversations.value = (await http.get("/ai/conversations", {
    params: { keyword: keyword.value },
  })) as any[];
}
// 加载可挂载的知识库列表
async function loadKnowledgeBases() {
  knowledgeBases.value = (await http.get("/knowledge/bases")) as any[];
}
/**
 * 切换到指定会话：先中止正在进行的生成，再拉取该会话的历史消息
 * @param item 会话列表项（至少包含 id）
 */
async function selectConversation(item: any) {
  if (loading.value) stop();
  currentId.value = Number(item.id);
  messages.value = (await http.get(
    `/ai/conversations/${item.id}/messages`
  )) as any[];
  historyOpen.value = false;
  await scrollBottom();
}
// 开始新会话：清空当前会话与消息（真正的会话记录在首次发送时由 ensureConversation 创建）
function newConversation() {
  if (loading.value) stop();
  currentId.value = undefined;
  messages.value = [];
  input.value = "";
  historyOpen.value = false;
}
// 重命名会话：弹出输入框并校验非空，确认后更新标题并刷新会话列表
async function rename(item: any) {
  const result = await ElMessageBox.prompt("请输入会话名称", "重命名会话", {
    inputValue: item.title,
    inputPattern: /\S+/,
    inputErrorMessage: "会话名称不能为空",
  });
  await http.put(`/ai/conversations/${item.id}`, { title: result.value });
  await loadConversations();
}
// 删除会话：二次确认后调用删除接口；若删除的是当前会话则重置为新会话状态
async function removeConversation(item: any) {
  await ElMessageBox.confirm(
    `确定删除会话“${item.title}”及全部消息吗？`,
    "删除会话",
    { type: "warning" }
  );
  await http.delete(`/ai/conversations/${item.id}`);
  if (Number(currentId.value) === Number(item.id)) newConversation();
  await loadConversations();
  ElMessage.success("会话已删除");
}
/**
 * 确保当前存在会话：已有会话直接返回其 id，否则先创建一个“新会话”再返回新 id
 * @returns 当前会话 id
 */
async function ensureConversation() {
  if (currentId.value) return currentId.value;
  const result: any = await http.post("/ai/conversations", { title: "新会话" });
  currentId.value = Number(result.id);
  return currentId.value;
}
// 等待 DOM 更新后将消息滚动容器滚动到底部（setScrollTop 传入极大值）
function scrollBottom() {
  return nextTick(() => box.value?.setScrollTop(999999));
}

/**
 * 发送当前输入的问题并流式接收模型回答
 * 流程：确保会话 -> 追加用户消息 -> 追加空的助手占位消息 -> 发起 SSE 流式请求 ->
 * 逐事件更新助手消息内容/引用/元信息；异常或中止时将消息标记为 FAILED。
 */
async function send() {
  const question = input.value.trim();
  // 空内容或正在生成时直接忽略，避免重复提交
  if (!question || loading.value) return;
  const conversationId = await ensureConversation();
  const userMessage = {
    role: "user",
    content: question,
    status: "SUCCESS",
    created_at: new Date().toISOString(),
  };
  // 先把用户消息追加到列表并清空输入框
  messages.value.push(userMessage);
  input.value = "";
  // 构造请求上下文：排除 system 消息与失败消息，只保留 role 与 content
  const requestMessages = messages.value
    .filter(
      (message) => message.role !== "system" && message.status !== "FAILED"
    )
    .map(({ role, content }) => ({ role, content }));
  // 预先追加一条空内容的助手消息，后续流式返回的增量内容会逐块写入这条消息
  messages.value.push({
    role: "assistant",
    content: "",
    status: "STREAMING",
    created_at: new Date().toISOString(),
  });
  // 必须始终修改数组中的 Vue 响应式代理；修改 push 前的原始对象不会触发逐块重绘。
  const answer: any = messages.value[messages.value.length - 1];
  loading.value = true;
  controller = new AbortController();
  await scrollBottom();
  try {
    // 直接使用 fetch 请求 SSE 流式接口（需要手动携带 token 与事件流请求头）
    const response = await fetch("/api/ai/chat/stream", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${localStorage.getItem("fis_token")}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        messages: requestMessages,
        model: model.value || null,
        temperature: temperature.value,
        conversationId,
        knowledgeBaseIds: knowledgeBaseIds.value,
      }),
    });
    if (!response.ok) {
      // 非 2xx 响应：尝试解析后端 JSON 中的错误信息，失败则使用默认文案
      let message = "模型请求失败";
      try {
        message = (await response.json()).message || message;
      } catch {}
      throw new Error(message);
    }
    if (!response.body) throw new Error("浏览器不支持流式响应");
    // 读取响应体流：TextDecoder 把字节解码为文本，buffer 用于拼接被网络分片截断的事件
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let buffer = "",
      streamError = "";
    /**
     * 解析并处理单个 SSE 事件块（以空行分隔的一段文本）
     * @param block 一段 SSE 文本，可能包含 event: 与 data: 行
     * 根据事件类型更新 answer：delta 追加内容，sources 写入引用，done 完成，error 记录错误
     */
    const consume = (block: string) => {
      let event = "message",
        data = "";
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (!data) return;
      let payload: any = {};
      try {
        payload = JSON.parse(data);
      } catch {
        return;
      }
      // delta：模型输出的增量文本，追加到助手消息并保持滚动到底部
      if (event === "delta") {
        answer.content += payload.content || "";
        scrollBottom();
      } else if (event === "sources") {
        // sources：知识库引用来源列表
        answer.sources = payload || [];
      } else if (event === "done") {
        // done：生成结束，记录模型名、Token 用量与展示用元信息
        answer.status = "SUCCESS";
        answer.model = payload.model;
        answer.total_tokens = payload.usage?.total_tokens;
        answer.meta = `${payload.model || "模型"} · ${
          payload.usage?.total_tokens || 0
        } Tokens`;
      } else if (event === "error")
        // error：后端返回的流式错误信息，先记录后续统一抛出
        streamError = payload.message || "模型流式响应失败";
    };
    // 循环读取流数据：按空行切分 SSE 事件块；最后一块可能不完整，留在 buffer 中等下次拼接
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || "";
      blocks.forEach(consume);
      if (done) {
        // 流结束：若 buffer 仍有残留内容，则作为最后一个事件处理
        if (buffer.trim()) consume(buffer);
        break;
      }
      if (streamError) throw new Error(streamError);
    }
    if (streamError) throw new Error(streamError);
    // 流正常结束但没有任何内容，视为异常
    if (!answer.content) throw new Error("模型没有返回内容");
  } catch (error: any) {
    if (error?.name === "AbortError") {
      // 用户主动点击“停止”：标记为已停止；若尚未产生任何内容则移除占位消息
      answer.status = "FAILED";
      answer.meta = "已停止生成";
      if (!answer.content) messages.value.pop();
    } else {
      // 其他错误：标记失败、兜底展示失败文案并弹出错误提示
      answer.status = "FAILED";
      answer.error_message = error.message;
      answer.content = answer.content || `请求失败：${error.message}`;
      ElMessage.error(error.message);
    }
  } finally {
    // 无论成功失败：重置 loading 与取消控制器，刷新会话列表（标题/最后一条消息/计数）并滚动到底部
    loading.value = false;
    controller = undefined;
    await loadConversations();
    await scrollBottom();
  }
}
// 停止当前正在进行的流式生成（通过 AbortController 中断请求）
function stop() {
  controller?.abort();
  loading.value = false;
}
// 页面挂载后加载会话历史与知识库选项
onMounted(() => {
  loadConversations();
  loadKnowledgeBases();
});
</script>

<template>
  <!-- AI 聊天页面：左（会话历史）+ 中（对话内容）+ 右（推理参数）三栏布局 -->
  <div class="chat-page">
    <div :class="['model-chat-layout', { historyOpen }]">
      <!-- 左侧：会话历史面板 -->
      <el-card shadow="never" class="ai-history-panel"
        ><template #header
          ><div class="history-head">
            <b>对话记录</b
            ><el-button
              type="primary"
              :icon="Plus"
              size="small"
              @click="newConversation"
              >新会话</el-button
            >
          </div></template
        >
        <!-- 历史会话搜索框：输入关键字时重新拉取会话列表 -->
        <div class="history-search">
          <el-input
            v-model="keyword"
            clearable
            :prefix-icon="Search"
            placeholder="搜索历史会话"
            @input="loadConversations"
          />
        </div>
        <!-- 会话列表：“开始新对话”入口 + 历史会话项 -->
        <el-scrollbar class="history-scroll"
          ><button
            :class="['history-item', { active: !currentId }]"
            @click="newConversation"
          >
            <span class="history-icon"
              ><el-icon><ChatDotRound /></el-icon
            ></span>
            <div>
              <b>开始新对话</b>
              <p>向模型发起一个新问题</p>
            </div></button
          ><!-- 历史会话项：点击切换会话，右侧按钮可重命名 / 删除 --><button
            v-for="item in conversations"
            :key="item.id"
            :class="[
              'history-item',
              { active: Number(currentId) === Number(item.id) },
            ]"
            @click="selectConversation(item)"
          >
            <span class="history-icon"
              ><el-icon><ChatDotRound /></el-icon
            ></span>
            <div>
              <b>{{ item.title }}</b>
              <p>{{ item.last_content || "暂无消息" }}</p>
              <time
                >{{ formatTime(item.updated_at) }} ·
                {{ item.message_count }} 条消息</time
              >
            </div>
            <span class="history-actions"
              ><el-button
                text
                :icon="Edit"
                @click.stop="rename(item)" /><el-button
                text
                type="danger"
                :icon="Delete"
                @click.stop="removeConversation(item)"
            /></span></button
          ><el-empty
            v-if="keyword && !conversations.length"
            description="没有匹配的会话"
            :image-size="60" /></el-scrollbar
      ></el-card>

      <!-- 中间：当前对话区（标题栏 + 消息列表 + 知识库挂载 + 输入区） -->
      <el-card shadow="never" class="conversation"
        ><template #header
          ><div class="conversation-head">
            <div class="assistant-id">
              <div class="assistant-logo">
                <el-icon><ChatDotRound /></el-icon>
              </div>
              <div>
                <b>{{ currentConversation?.title || "企业智能助手" }}</b
                ><span><i></i> 流式模型服务在线</span>
              </div>
            </div>
            <div class="conversation-actions">
              <el-button
                class="mobile-history"
                text
                :icon="Menu"
                @click="historyOpen = !historyOpen"
              /><el-tag type="success" effect="plain" round>Markdown</el-tag
              ><el-button :icon="Plus" @click="newConversation"
                >新建会话</el-button
              >
            </div>
          </div></template
        >
        <!-- 消息列表区：空状态欢迎语 / 消息气泡（AI 消息支持 Markdown 与流式光标） -->
        <el-scrollbar ref="box" class="message-scroll"
          ><div class="message-list">
            <!-- 暂无消息时的欢迎占位 -->
            <div v-if="!messages.length" class="ai-empty-welcome">
              <div>
                <el-icon><ChatDotRound /></el-icon>
              </div>
              <h3>有什么可以帮你？</h3>
              <p>支持 Markdown、代码块、表格，并实时流式生成回答</p>
            </div>
            <!-- 逐条渲染消息：按角色区分用户 / AI 气泡，AI 消息用 v-html 渲染 Markdown -->
            <div
              v-for="(message, index) in messages"
              :key="message.id || index"
              :class="[
                'chat-message',
                message.role,
                { error: message.status === 'FAILED' },
              ]"
            >
              <el-avatar :size="34">{{
                message.role === "user" ? "管" : "AI"
              }}</el-avatar>
              <div
                :class="[
                  'bubble',
                  {
                    typing:
                      message.role === 'assistant' &&
                      !message.content &&
                      loading &&
                      index === messages.length - 1,
                  },
                ]"
              >
                <!-- 正在生成且尚无内容时，显示三个跳动的“输入中”圆点 -->
                <template
                  v-if="
                    message.role === 'assistant' &&
                    !message.content &&
                    loading &&
                    index === messages.length - 1
                  "
                  ><i></i><i></i><i></i
                ></template>
                <div
                  v-else-if="message.role === 'assistant'"
                  class="markdown-body"
                  v-html="markdown(message.content)"
                />
                <p v-else>{{ message.content }}</p>
                <!-- 知识库引用来源：按文档分组，可展开查看具体片段 -->
                <div
                  v-if="message.role === 'assistant' && message.sources?.length"
                  class="citation-list"
                >
                  <div class="citation-title">参考来源</div>
                  <details
                    v-for="group in groupedSources(message.sources)"
                    :key="group.documentName"
                  >
                    <summary>
                      第 {{ group.pages.join("、") }} 页<span>
                        · {{ group.documentName }}</span
                      >
                    </summary>
                    <div v-for="item in group.items" :key="item.chunkId">
                      <p>
                        第 {{ item.pageNumber || "—" }} 页：{{ item.content }}
                      </p>
                    </div>
                  </details>
                </div>
                <!-- 消息元信息（模型名与 Token 数）；生成中在末尾显示流式光标 -->
                <span v-if="message.meta">{{ message.meta }}</span
                ><i
                  v-if="
                    message.content && loading && index === messages.length - 1
                  "
                  class="stream-cursor"
                ></i>
              </div>
            </div></div
        ></el-scrollbar>
        <!-- 知识库挂载区：多选知识库后，回答将严格引用所选知识库内容 -->
        <div class="knowledge-mount">
          <span>挂载知识库</span
          ><el-select
            v-model="knowledgeBaseIds"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
            filterable
            placeholder="选择后，回答将严格引用知识库"
            :disabled="loading"
            ><el-option
              v-for="base in knowledgeBases"
              :key="base.id"
              :label="base.name"
              :value="Number(base.id)" /></el-select
          ><small v-if="knowledgeBaseIds.length"
            >已挂载
            {{ knowledgeBaseIds.length }} 个知识库，将启用混合检索与引用</small
          >
        </div>
        <!-- 消息输入区：Enter 发送、Shift+Enter 换行；生成中显示停止按钮，否则显示发送按钮 -->
        <div class="chat-input">
          <el-input
            v-model="input"
            type="textarea"
            :autosize="{ minRows: 2, maxRows: 6 }"
            resize="none"
            placeholder="输入问题，Enter 发送，Shift + Enter 换行"
            @keydown.enter.exact.prevent="send"
          />
          <div>
            <span>内容支持 Markdown，模型生成结果请核实后使用</span
            ><el-button
              v-if="loading"
              type="danger"
              plain
              :icon="VideoPause"
              @click="stop"
              >停止</el-button
            ><el-button
              v-else
              type="primary"
              :icon="Promotion"
              :disabled="!input.trim()"
              @click="send"
              >发送</el-button
            >
          </div>
        </div>
      </el-card>

      <!-- 右侧：推理参数面板（临时指定模型、Temperature 滑块） -->
      <el-card shadow="never" class="parameter-panel"
        ><template #header
          ><b
            ><el-icon><Setting /></el-icon> 推理参数</b
          ></template
        ><el-form label-position="top"
          ><el-form-item label="临时指定模型"
            ><el-input
              v-model="model"
              placeholder="留空使用后台默认模型" /></el-form-item
          ><el-form-item
            ><template #label
              ><div class="slider-label">
                <span>Temperature</span><b>{{ temperature }}</b>
              </div></template
            ><el-slider
              v-model="temperature"
              :min="0"
              :max="2"
              :step="0.1" /></el-form-item></el-form
        ><el-divider />
        <!-- 功能说明区：介绍流式 Markdown 输出能力 -->
        <div class="parameter-tip">
          <b>流式 Markdown</b>
          <p>回答会逐字显示，支持标题、列表、引用、代码块、链接和表格。</p>
        </div>
        <!-- 跳转到模型设置页面 -->
        <router-link to="/ai/settings"
          ><el-button plain class="config-link"
            >前往模型设置</el-button
          ></router-link
        ></el-card
      >
    </div>
  </div>
</template>
