<script setup lang="ts">
/**
 * UniversalFilePreview —— 通用文件预览弹窗组件
 *
 * 功能：根据文件扩展名 / MIME 类型自动选择预览方式并在弹窗中展示：
 * - Office 文档（doc/docx/xls/xlsx/xlsm/ppt/pptx）：优先通过后端转 PDF 预览，docx 转 PDF 失败时降级为 mammoth 转 HTML；
 * - PDF：直接用 iframe 加载 blob URL；
 * - 图片：支持 25% 步进缩放（25%~300%）与“适应窗口”重置；
 * - Markdown：marked 渲染 + DOMPurify 清洗后展示；
 * - 纯文本 / 代码类文本：原样展示在 <pre> 中；
 * - 音视频：使用原生 video/audio 控件播放；
 * - 其余格式给出“暂不支持在线解析”的提示，并始终支持下载原文件。
 *
 * Props：
 *   - modelValue: 弹窗是否可见（支持 v-model）；
 *   - file: 文件信息对象（含 original_name/file_name/name、size_bytes/size、content_type 等）；
 *   - sourceUrl: 文件原始下载/预览地址；
 *   - officePdfUrl?: Office 文档转 PDF 的预览地址（可选）。
 * Emits：
 *   - update:modelValue(value: boolean): 同步弹窗显隐状态。
 */
// Vue 组合式 API
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
// Element Plus 消息提示（下载失败时提示）
import { ElMessage } from "element-plus";
// Element Plus 图标：下载、文档、刷新（适应窗口）、放大、缩小
import {
  Download,
  Document,
  RefreshRight,
  ZoomIn,
  ZoomOut,
} from "@element-plus/icons-vue";

// 组件入参：弹窗显隐、文件信息、原始地址、Office 转 PDF 预览地址
const props = defineProps<{
  modelValue: boolean;
  file: any;
  sourceUrl: string;
  officePdfUrl?: string;
}>();
// 支持 v-model 的更新事件
const emit = defineEmits<{
  (event: "update:modelValue", value: boolean): void;
}>();
// 可读写的 v-model 计算属性：get 读取父组件传入值，set 通过事件回传
const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit("update:modelValue", value),
});
// 加载态、错误信息、当前采用的预览类型、生成的 blob URL、渲染后的 HTML、纯文本内容、图片缩放百分比
const loading = ref(false),
  error = ref(""),
  kind = ref("unsupported"),
  blobUrl = ref(""),
  html = ref(""),
  textContent = ref(""),
  zoom = ref(100);
// 可转 PDF 预览的 Office 文档扩展名集合
const officeExtensions = new Set([
  "doc",
  "docx",
  "xls",
  "xlsx",
  "xlsm",
  "ppt",
  "pptx",
]);
// 可直接以图片方式预览的扩展名集合
const imageExtensions = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp"]);
// 以纯文本方式展示的扩展名集合（文本/配置/代码类文件）
const textExtensions = new Set([
  "txt",
  "log",
  "json",
  "xml",
  "yaml",
  "yml",
  "csv",
  "ini",
  "properties",
  "sql",
  "java",
  "js",
  "ts",
  "vue",
  "css",
  "html",
]);
// 文件展示名称：兼容不同接口字段命名，兜底为“未命名文件”
const name = computed(
  () =>
    props.file?.original_name ||
    props.file?.file_name ||
    props.file?.name ||
    "未命名文件"
);
// 文件扩展名（小写、不含点），用于判断预览方式
const extension = computed(() =>
  name.value.includes(".") ? name.value.split(".").pop()!.toLowerCase() : ""
);
// 格式化后的文件大小文案（无大小时为空字符串）
const sizeText = computed(() =>
  formatBytes(Number(props.file?.size_bytes || props.file?.size || 0))
);
// 根据扩展名 / MIME 类型生成中文类型标签，供弹窗头部展示
const typeLabel = computed(() =>
  officeExtensions.has(extension.value)
    ? "Office 文档"
    : extension.value === "pdf"
    ? "PDF 文档"
    : ["md", "markdown"].includes(extension.value)
    ? "Markdown"
    : imageExtensions.has(extension.value)
    ? "图片"
    : props.file?.content_type || "文件"
);

/** 构造带登录 token 的请求头 */
function tokenHeaders(): Record<string, string> {
  const token = localStorage.getItem("fis_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}
/** 发起带鉴权的文件请求：响应失败时尽量解析后端返回的错误信息并抛出异常 */
async function request(url: string) {
  const response = await fetch(url, { headers: tokenHeaders() });
  if (!response.ok) {
    let message = "文件读取失败";
    try {
      const data = await response.json();
      message = data.message || message;
    } catch {}
    throw new Error(message);
  }
  return response;
}
/** 为 blob 创建对象 URL（先释放旧的），并记录到 blobUrl 供模板渲染使用 */
function makeUrl(blob: Blob) {
  clearUrl();
  blobUrl.value = URL.createObjectURL(blob);
  return blobUrl.value;
}
/** 释放当前持有的 blob URL，避免内存泄漏 */
function clearUrl() {
  if (blobUrl.value) {
    URL.revokeObjectURL(blobUrl.value);
    blobUrl.value = "";
  }
}
/** 将字节数格式化为 B / KB / MB / GB 文案 */
function formatBytes(value: number) {
  if (!value) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1048576) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1073741824) return `${(value / 1048576).toFixed(1)} MB`;
  return `${(value / 1073741824).toFixed(2)} GB`;
}

/**
 * 根据当前文件类型加载并准备预览内容：
 * 依次尝试 Office 转 PDF（或 docx 降级 HTML）-> 图片 / PDF / 音视频 -> Markdown -> 纯文本，
 * 均不匹配时给出“暂不支持在线解析”的错误提示。
 * 副作用：更新 loading / error / kind / html / textContent / blobUrl 等状态。
 */
async function load() {
  if (!visible.value || !props.file) return;
  // 每次重新加载前重置状态并释放上一次的 blob URL
  loading.value = true;
  error.value = "";
  html.value = "";
  textContent.value = "";
  kind.value = "unsupported";
  zoom.value = 100;
  clearUrl();
  try {
    const ext = extension.value;
    if (officeExtensions.has(ext)) {
      try {
        // Office 文件：优先后端转换出的 PDF 预览地址，未提供时按 sourceUrl 规则推导
        const response = await request(
          props.officePdfUrl ||
            `${props.sourceUrl.replace(/\/preview(?:-pdf)?$/, "")}/preview-pdf`
        );
        makeUrl(await response.blob());
        kind.value = "pdf";
        return;
      } catch (officeError) {
        // 仅 docx 允许降级：用 mammoth 转成 HTML 并通过 DOMPurify 清洗后展示
        if (ext !== "docx") throw officeError;
        const response = await request(props.sourceUrl),
          buffer = await response.arrayBuffer();
        const mammoth = await import("mammoth");
        const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
        const DOMPurify = (await import("dompurify")).default;
        html.value = DOMPurify.sanitize(result.value, {
          USE_PROFILES: { html: true },
        });
        kind.value = "document";
        return;
      }
    }
    // 其他类型：先按原始地址拉取完整 blob，再根据扩展名与 MIME 类型判断
    const response = await request(props.sourceUrl),
      blob = await response.blob();
    if (imageExtensions.has(ext) || blob.type.startsWith("image/")) {
      makeUrl(blob);
      kind.value = "image";
      return;
    }
    if (ext === "pdf" || blob.type === "application/pdf") {
      makeUrl(blob);
      kind.value = "pdf";
      return;
    }
    // 视频：mp4/webm/mov 或 video/* 类型
    if (
      blob.type.startsWith("video/") ||
      ["mp4", "webm", "mov"].includes(ext)
    ) {
      makeUrl(blob);
      kind.value = "video";
      return;
    }
    // 音频：mp3/wav/ogg/m4a 或 audio/* 类型
    if (
      blob.type.startsWith("audio/") ||
      ["mp3", "wav", "ogg", "m4a"].includes(ext)
    ) {
      makeUrl(blob);
      kind.value = "audio";
      return;
    }
    if (["md", "markdown"].includes(ext)) {
      // Markdown：marked 解析为 HTML（启用 GFM 与换行），再经 DOMPurify 清洗防 XSS
      const source = await blob.text(),
        { marked } = await import("marked"),
        DOMPurify = (await import("dompurify")).default;
      html.value = DOMPurify.sanitize(
        await marked.parse(source, { gfm: true, breaks: true }),
        { USE_PROFILES: { html: true } }
      );
      kind.value = "markdown";
      return;
    }
    if (textExtensions.has(ext) || blob.type.startsWith("text/")) {
      // 文本/代码文件：直接读取文本内容
      textContent.value = await blob.text();
      kind.value = "text";
      return;
    }
    // 走到这里说明没有对应的在线预览方式
    error.value = "该格式暂不支持在线解析，可下载后使用本地应用打开";
  } catch (e: any) {
    // 统一兜底错误信息
    error.value = e?.message || "文件预览失败，请下载后查看";
  } finally {
    loading.value = false;
    await nextTick();
  }
}
/** 下载原文件：带 token 获取 blob，创建临时 <a> 触发浏览器下载，1 秒后释放对象 URL */
async function download() {
  try {
    const response = await request(props.sourceUrl),
      url = URL.createObjectURL(await response.blob()),
      link = document.createElement("a");
    link.href = url;
    link.download = name.value;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e: any) {
    ElMessage.error(e?.message || "文件下载失败");
  }
}
// 弹窗打开状态、文件 id、文件地址变化时重新加载预览（immediate 使首次传入有效文件时立即加载）
watch(() => [props.modelValue, props.file?.id, props.sourceUrl], load, {
  immediate: true,
});
// 组件卸载时释放 blob URL
onBeforeUnmount(clearUrl);
</script>

<template>
  <!-- 预览弹窗：宽屏展示，关闭时销毁内容并在关闭动画结束后清理 blob URL -->
  <el-dialog
    v-model="visible"
    class="universal-preview-dialog"
    width="92%"
    top="4vh"
    destroy-on-close
    append-to-body
    @closed="clearUrl"
  >
    <!-- 弹窗头部：文件图标、文件名、类型标签与大小 -->
    <template #header
      ><div class="preview-dialog-header">
        <span class="preview-file-icon"
          ><el-icon><Document /></el-icon
        ></span>
        <div>
          <b>{{ name }}</b
          ><span>{{ typeLabel }}<i v-if="sizeText">·</i>{{ sizeText }}</span>
        </div>
      </div></template
    >
    <!-- 工具栏：左侧标题；右侧为图片缩放控制（仅图片类型显示）与下载原文件按钮 -->
    <div class="preview-toolbar">
      <span>在线预览</span>
      <div>
        <template v-if="kind === 'image'"
          ><el-button
            text
            :icon="ZoomOut"
            :disabled="zoom <= 25"
            @click="zoom -= 25"
          /><em>{{ zoom }}%</em
          ><el-button
            text
            :icon="ZoomIn"
            :disabled="zoom >= 300"
            @click="zoom += 25"
          /><el-button text :icon="RefreshRight" @click="zoom = 100"
            >适应窗口</el-button
          ></template
        ><el-button type="primary" plain :icon="Download" @click="download"
          >下载原文件</el-button
        >
      </div>
    </div>
    <!-- 预览舞台：按 error / kind 条件渲染错误占位、PDF iframe、图片、文档 HTML、纯文本或音视频 -->
    <div v-loading="loading" class="preview-stage">
      <!-- 错误占位：无法在线解析时展示错误原因，并可直接下载文件 -->
      <div v-if="error" class="preview-error">
        <el-icon><Document /></el-icon>
        <h3>暂时无法预览</h3>
        <p>{{ error }}</p>
        <el-button type="primary" :icon="Download" @click="download"
          >下载文件</el-button
        >
      </div>
      <iframe
        v-else-if="kind === 'pdf' && blobUrl"
        :src="blobUrl"
        title="PDF 文件预览"
        class="preview-pdf"
      />
      <div v-else-if="kind === 'image' && blobUrl" class="preview-image-scroll">
        <img :src="blobUrl" :alt="name" :style="{ width: `${zoom}%` }" />
      </div>
      <article
        v-else-if="kind === 'markdown' || kind === 'document'"
        :class="['preview-document', { 'is-markdown': kind === 'markdown' }]"
        v-html="html"
      />
      <pre v-else-if="kind === 'text'" class="preview-text">{{
        textContent
      }}</pre>
      <div v-else-if="kind === 'video' && blobUrl" class="preview-media">
        <video :src="blobUrl" controls />
      </div>
      <div v-else-if="kind === 'audio' && blobUrl" class="preview-media">
        <audio :src="blobUrl" controls />
      </div>
    </div>
  </el-dialog>
</template>
