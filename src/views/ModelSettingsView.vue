<script setup lang="ts">
/**
 * 模型设置页面
 * 页面用途：分别配置“语言模型（Chat Completion）”和“向量化（Embedding）”两套独立的 AI 服务。
 * 核心功能：加载与保存模型配置（含密钥加密保存）、分别测试语言模型和向量服务的连接。
 * 主要交互：统一保存全部配置；连接测试前需先保存，否则可能测试的是旧配置。
 */
// 依赖导入：Vue 生命周期与响应式工具
import { onMounted, reactive, ref } from "vue";
// 依赖导入：Element Plus 消息提示
import { ElMessage } from "element-plus";
// 依赖导入：Element Plus 图标（对话、连接、芯片、密钥、锁、播放）
import {
  ChatDotRound,
  Connection,
  Cpu,
  Key,
  Lock,
  VideoPlay,
} from "@element-plus/icons-vue";
// 依赖导入：统一封装的 HTTP 请求实例
import http from "../api";
// 按钮加载状态：保存中、测试语言模型中、测试向量服务中，以及当前配置记录 ID
const loading = ref(false),
  testingChat = ref(false),
  testingVector = ref(false),
  id = ref<number>();
// 模型配置表单：包含配置名称、提供方及两套服务的连接与生成参数
const form = reactive<any>({
  name: "测试模型配置",
  provider: "OPENAI_COMPATIBLE",
  // 语言模型（Chat Completion）配置：接口地址、密钥、模型名、温度与最大输出 Token
  chatApiUrl: "",
  chatApiKey: "",
  chatModel: "",
  temperature: 0.7,
  maxTokens: 4096,
  // 向量化（Embedding）配置：基础地址、接口路径、密钥、模型、维度与并发数
  vectorBaseUrl: "",
  vectorApiPath: "/v1/embeddings",
  vectorApiKey: "",
  embeddingModel: "",
  embeddingDimensions: 1024,
  vectorConcurrency: 3,
  enabled: true,
});
/**
 * 加载模型配置并回填表单
 * 优先使用已启用（enabled）的配置，若没有则取第一条；已保存的密钥使用掩码显示，不回显明文。
 */
async function load() {
  // 请求模型配置列表
  const rows: any = await http.get("/ai/settings");
  if (rows.length) {
    // 优先选中已启用的配置，否则退而取第一条
    const row = rows.find((item: any) => item.enabled) || rows[0];
    // 记录配置 ID，用于后续保存时判断新增还是更新
    id.value = row.id;
    // 将后端下划线字段映射到表单驼峰字段；已有密钥用“********”掩码填充
    Object.assign(form, {
      name: row.name,
      provider: row.provider,
      chatApiUrl: row.chat_api_url,
      chatApiKey: row.has_chat_api_key ? "********" : "",
      chatModel: row.chat_model,
      temperature: Number(row.temperature),
      maxTokens: row.max_tokens,
      vectorBaseUrl: row.vector_base_url,
      vectorApiPath: row.vector_api_path,
      vectorApiKey: row.has_vector_api_key ? "********" : "",
      embeddingModel: row.embedding_model,
      embeddingDimensions: row.embedding_dimensions,
      vectorConcurrency: row.vector_concurrency,
      enabled: row.enabled,
    });
  }
}
/**
 * 保存全部模型配置
 * 已有 ID 时走 PUT 更新，否则走 POST 新建并记录返回的 ID。
 * 副作用：成功后重新加载配置（密钥以掩码回显），并提示用户。
 */
async function save() {
  // 开启保存按钮加载状态
  loading.value = true;
  try {
    // 有配置 ID 则更新，否则新增并保存后端返回的 ID
    id.value
      ? await http.put(`/ai/settings/${id.value}`, form)
      : (id.value = ((await http.post("/ai/settings", form)) as any).id);
    ElMessage.success("语言模型和向量化服务配置已加密保存并即时生效");
    // 重新加载配置以同步后端最新状态
    await load();
  } finally {
    // 请求结束后关闭保存按钮加载状态
    loading.value = false;
  }
}
/**
 * 测试语言模型服务连接
 * 副作用：更新测试按钮加载状态，成功时提示使用的模型与延迟。
 */
async function testChat() {
  // 开启语言模型测试按钮加载状态
  testingChat.value = true;
  try {
    // 调用后端测试接口，返回模型名称与响应延迟
    const result: any = await http.post("/ai/settings/test/chat");
    ElMessage.success(
      `语言模型连接成功：${result.model}，${result.latencyMs}ms`
    );
  } finally {
    // 请求结束后关闭加载状态
    testingChat.value = false;
  }
}
/**
 * 测试向量化服务连接
 * 副作用：更新测试按钮加载状态，成功时提示模型、向量维度与延迟。
 */
async function testVector() {
  // 开启向量服务测试按钮加载状态
  testingVector.value = true;
  try {
    // 调用后端测试接口，返回模型名称、向量维度与响应延迟
    const result: any = await http.post("/ai/settings/test/vector");
    ElMessage.success(
      `向量服务连接成功：${result.model}，维度 ${result.dimensions}，${result.latencyMs}ms`
    );
  } finally {
    // 请求结束后关闭加载状态
    testingVector.value = false;
  }
}
// 生命周期：页面挂载后加载当前生效的模型配置
onMounted(load);
</script>

<template>
  <!-- 模型设置页容器：顶部工具区 + 下方两个并列的服务配置卡片 -->
  <div class="split-settings">
    <!-- 顶部工具区：左侧密钥安全提示，右侧为保存全部配置按钮 -->
    <div class="compact-page-tools">
      <!-- 密钥安全说明：两套 API Key 均加密保存且不回显明文 -->
      <el-alert
        title="密钥安全"
        description="两套 API Key 均使用 AES-256-GCM 分别加密保存，页面和接口不会返回明文。"
        type="info"
        show-icon
        :closable="false"
      /><el-button type="primary" :loading="loading" @click="save"
        >保存全部配置</el-button
      >
    </div>
    <!-- 服务配置区：左右并列的语言模型卡片与向量化服务卡片 -->
    <div class="service-grid">
      <!-- 语言模型配置卡片：配置 Chat Completion 服务的接口地址、密钥、模型名、最大 Tokens 与 Temperature -->
      <el-card shadow="never" class="service-card chat-service"
        ><template #header
          ><div class="service-title">
            <div class="service-icon">
              <el-icon><ChatDotRound /></el-icon>
            </div>
            <div><b>语言模型配置</b><span>Chat Completion Service</span></div>
            <el-tag type="success" round>独立服务</el-tag>
          </div></template
        ><el-form label-position="top"
          ><el-form-item label="语言模型接口地址" required
            ><el-input
              v-model="form.chatApiUrl"
              placeholder="https://api.deepseek.com/chat/completions"
              ><template #prefix
                ><el-icon
                  ><Connection /></el-icon></template></el-input></el-form-item
          ><el-form-item label="语言模型 API Key" required
            ><el-input
              v-model="form.chatApiKey"
              type="password"
              show-password
              placeholder="请输入语言模型密钥"
              ><template #prefix
                ><el-icon><Key /></el-icon></template></el-input
          ></el-form-item>
          <!-- 模型名称与最大 Tokens 并排填写 -->
          <div class="two-cols">
            <el-form-item label="模型名称" required
              ><el-input
                v-model="form.chatModel"
                placeholder="deepseek-chat" /></el-form-item
            ><el-form-item label="最大 Tokens"
              ><el-input-number
                v-model="form.maxTokens"
                :min="128"
                :max="32768"
            /></el-form-item>
          </div>
          <!-- Temperature 滑块：标签右侧实时显示当前取值 -->
          <el-form-item
            ><template #label
              ><div class="slider-label">
                <span>Temperature</span><b>{{ form.temperature }}</b>
              </div></template
            ><el-slider
              v-model="form.temperature"
              :min="0"
              :max="2"
              :step="0.1" /></el-form-item
          ><el-button :icon="VideoPlay" :loading="testingChat" @click="testChat"
            >测试语言模型连接</el-button
          ></el-form
        ></el-card
      >
      <!-- 向量化服务配置卡片：配置 Embedding 服务的基础地址、接口路径、密钥、模型、维度与并发数 -->
      <el-card shadow="never" class="service-card vector-service"
        ><template #header
          ><div class="service-title">
            <div class="service-icon">
              <el-icon><Cpu /></el-icon>
            </div>
            <div>
              <b>向量化服务配置</b><span>Embedding / Vectorize Service</span>
            </div>
            <el-tag type="warning" round>独立服务</el-tag>
          </div></template
        ><el-form label-position="top"
          ><el-form-item label="向量化基础地址" required
            ><el-input
              v-model="form.vectorBaseUrl"
              placeholder="https://api.siliconflow.cn"
              ><template #prefix
                ><el-icon
                  ><Connection /></el-icon></template></el-input></el-form-item
          ><el-form-item label="向量化接口路径" required
            ><el-input
              v-model="form.vectorApiPath"
              placeholder="/v1/embeddings" /></el-form-item
          ><el-form-item label="向量化 API Key" required
            ><el-input
              v-model="form.vectorApiKey"
              type="password"
              show-password
              placeholder="请输入向量服务密钥"
              ><template #prefix
                ><el-icon><Lock /></el-icon></template></el-input></el-form-item
          ><el-form-item label="向量化模型" required
            ><el-input
              v-model="form.embeddingModel"
              placeholder="BAAI/bge-large-zh-v1.5"
          /></el-form-item>
          <!-- 向量维度与并发数量并排填写 -->
          <div class="two-cols">
            <el-form-item label="向量维度"
              ><el-input-number
                v-model="form.embeddingDimensions"
                :min="1024"
                :max="1024" /></el-form-item
            ><el-form-item label="并发数量"
              ><el-input-number
                v-model="form.vectorConcurrency"
                :min="1"
                :max="16"
            /></el-form-item>
          </div>
          <!-- 向量服务连接测试按钮：调用后端测试当前已保存的向量配置 -->
          <el-button
            :icon="VideoPlay"
            :loading="testingVector"
            @click="testVector"
            >测试向量化服务连接</el-button
          ></el-form
        ></el-card
      >
    </div>
  </div>
</template>
