<script setup lang="ts">
/**
 * KnowledgePdfPreview —— 知识库 PDF 预览组件
 *
 * 功能：按 fileId 从后端拉取 PDF 文件流并渲染为 canvas，支持上下翻页、刷新重载，
 * 并根据传入的 highlightText 在页面文字中匹配关键词，叠加高亮框并自动滚动到首个命中位置。
 *
 * Props：
 *   - fileId: 文档 id（用于请求 `/api/files/{fileId}/preview`）；
 *   - page?: 初始定位的页码（从 1 开始，默认第 1 页）；
 *   - highlightText?: 需要高亮的文本（如检索命中的句子/关键词）。
 * 说明：组件无 emits，纯展示与内部翻页交互。
 */
// Vue 组合式 API：DOM 更新等待、卸载钩子、响应式引用、侦听器
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
// Element Plus 消息提示（当前组件暂未直接使用，保留导入）
import { ElMessage } from "element-plus";
// Element Plus 图标：上一页、下一页、刷新
import { ArrowLeft, ArrowRight, RefreshRight } from "@element-plus/icons-vue";
// pdf.js：获取文档、全局 Worker 配置、坐标变换工具与文档代理类型
import {
  getDocument,
  GlobalWorkerOptions,
  Util,
  type PDFDocumentProxy,
} from "pdfjs-dist";
// 以 URL 方式引入 pdf.js 的 worker 脚本（构建工具会自动处理资源路径）
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// 指定 pdf.js 解析 PDF 时使用的 worker 地址
GlobalWorkerOptions.workerSrc = workerUrl;

// 组件入参：文档 id、初始页码、需要高亮的文本
const props = defineProps<{
  fileId: number | string;
  page?: number;
  highlightText?: string;
}>();
// 渲染 PDF 页面的 canvas 元素引用
const canvas = ref<HTMLCanvasElement>();
// 外层滚动容器引用（用于测量可用宽度与滚动定位高亮位置）
const stage = ref<HTMLElement>();
// 加载中状态、错误信息、总页数、当前页码、当前页的高亮框列表
const loading = ref(false),
  error = ref(""),
  totalPages = ref(0),
  currentPage = ref(1),
  boxes = ref<any[]>([]);
// pdf.js 文档代理对象（当前打开的 PDF）与最近一次渲染任务（用于取消上一次未完成的渲染）
let documentProxy: PDFDocumentProxy | undefined;
let renderTask: any;

/** 构造带登录 token 的请求头，供 fetch 拉取受保护的 PDF 文件 */
function headers(): Record<string, string> {
  const token = localStorage.getItem("fis_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}
/** 文本归一化：去除所有空白字符以及零宽字符，便于跨换行/排版的文本匹配 */
function normalize(value: string) {
  return (value || "").replace(/\s+/g, "").replace(/[​-‍﻿]/g, "");
}

/**
 * 加载 PDF 文档：请求文件流 -> 用 pdf.js 解析 -> 统计总页数 -> 渲染目标页（页码越界时自动收敛到有效范围）
 */
async function loadDocument() {
  if (!props.fileId) return;
  loading.value = true;
  error.value = "";
  try {
    // 通过 fetch 携带 token 获取 PDF 二进制数据
    const response = await fetch(`/api/files/${props.fileId}/preview`, {
      headers: headers(),
    });
    if (!response.ok) throw new Error("PDF 文件读取失败");
    const data = await response.arrayBuffer();
    // 解析 PDF 并记录总页数
    documentProxy = await getDocument({ data }).promise;
    totalPages.value = documentProxy.numPages;
    // 将入参页码限制在 [1, 总页数] 范围内后再渲染
    await renderPage(
      Math.min(Math.max(Number(props.page || 1), 1), totalPages.value)
    );
  } catch (e: any) {
    // 记录错误信息，由模板展示错误占位
    error.value = e?.message || "PDF 预览失败";
  } finally {
    loading.value = false;
  }
}

/**
 * 渲染指定页码到 canvas，并根据 highlightText 计算高亮框位置。
 * @param pageNumber 要渲染的页码（从 1 开始）
 * 副作用：更新 currentPage、boxes，并滚动到首个高亮位置。
 */
async function renderPage(pageNumber: number) {
  if (!documentProxy || !canvas.value) return;
  currentPage.value = pageNumber;
  // 取消上一次尚未完成的渲染任务，避免并发渲染同一个 canvas 报错
  renderTask?.cancel?.();
  const page = await documentProxy.getPage(pageNumber);
  // 按容器可用宽度自适应缩放比例，并限制在 0.65 ~ 1.55 之间
  const containerWidth = stage.value?.clientWidth || 720;
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(
    1.55,
    Math.max(0.65, (containerWidth - 36) / baseViewport.width)
  );
  const viewport = page.getViewport({ scale });
  const target = canvas.value;
  const context = target.getContext("2d");
  if (!context) return;
  // 根据缩放后的视口尺寸设置 canvas 的像素尺寸与 CSS 尺寸
  target.width = Math.floor(viewport.width);
  target.height = Math.floor(viewport.height);
  target.style.width = `${viewport.width}px`;
  target.style.height = `${viewport.height}px`;
  // 渲染前清空旧的高亮框
  boxes.value = [];
  renderTask = page.render({
    canvasContext: context,
    canvas: target,
    viewport,
  });
  await renderTask.promise;
  // 读取页面文字内容，用于定位高亮词
  const textContent = await page.getTextContent();
  const normalizedHighlight = normalize(props.highlightText || "");
  // 将高亮文本拆分为候选词：连续中文（2 字以上）或英文/数字/符号组成的词（4 字符以上）
  const tokens =
    normalizedHighlight.match(
      /[\p{Script=Han}]{2,}|[A-Za-z0-9][A-Za-z0-9._:/-]{3,}/gu
    ) || [];
  const candidates: any[] = [];
  // 遍历页面中每个文本片段，换算为 canvas 坐标系下的矩形区域
  for (const item of textContent.items as any[]) {
    const text = normalize(item.str || "");
    if (!text) continue;
    // 将 PDF 文本坐标系变换到当前视口坐标系
    const transform = Util.transform(viewport.transform, item.transform);
    const height = Math.max(
      12,
      Math.hypot(transform[2], transform[3]) ||
        Math.abs(item.height * scale) ||
        12
    );
    candidates.push({
      text,
      x: transform[4],
      y: transform[5] - height,
      width: Math.max(10, item.width * scale),
      height,
    });
  }
  if (candidates.length) {
    // 用候选词（最多截取前 10 个字符）去匹配文本片段
    const matched = tokens.length
      ? candidates.filter((item) =>
          tokens.some((token) =>
            item.text.includes(token.slice(0, Math.min(token.length, 10)))
          )
        )
      : [];
    /* 匹配不到时不回退到首段，避免出现错误的假高亮。 */
    // 最多保留前 3 个命中框，防止高亮区域过多影响阅读
    boxes.value = matched.slice(0, 3);
  }
  await nextTick();
  // 把滚动容器定位到首个高亮框上方约 100px 处，让高亮内容进入视野
  if (stage.value)
    stage.value.scrollTop = Math.max(0, (boxes.value[0]?.y || 0) - 100);
}

/** 翻页：在当前页码基础上增加/减少 delta，并限制在 [1, totalPages] 范围内后重新渲染 */
function changePage(delta: number) {
  const page = Math.min(
    Math.max(currentPage.value + delta, 1),
    totalPages.value
  );
  if (page !== currentPage.value) renderPage(page);
}
/** 刷新：重新加载并渲染当前 PDF */
function reload() {
  loadDocument();
}
// 监听文档 id、目标页码、高亮文本变化时重新加载（immediate 保证首次挂载立即执行）
watch(() => [props.fileId, props.page, props.highlightText], loadDocument, {
  immediate: true,
});
// 组件卸载时取消未完成的渲染任务并销毁 pdf.js 文档对象，释放资源
onBeforeUnmount(() => {
  renderTask?.cancel?.();
  (documentProxy as any)?.destroy?.();
});
</script>

<template>
  <!-- 根容器：同时作为滚动容器，用于测量可用宽度与滚动定位高亮 -->
  <div ref="stage" class="knowledge-pdf-preview">
    <!-- 顶部工具栏：当前页/总页数指示 + 上一页/下一页/刷新按钮 -->
    <div class="knowledge-pdf-toolbar">
      <span>第 {{ currentPage }} / {{ totalPages || "—" }} 页</span>
      <div>
        <el-button
          text
          :icon="ArrowLeft"
          :disabled="currentPage <= 1"
          @click="changePage(-1)"
        /><el-button
          text
          :icon="ArrowRight"
          :disabled="currentPage >= totalPages"
          @click="changePage(1)"
        /><el-button text :icon="RefreshRight" @click="reload" />
      </div>
    </div>
    <!-- 预览舞台：加载遮罩；有错误时展示错误文案，否则渲染 canvas 并在其上叠加高亮框 -->
    <div v-loading="loading" class="knowledge-pdf-stage">
      <div v-if="error" class="knowledge-pdf-error">{{ error }}</div>
      <div v-else class="knowledge-pdf-canvas-wrap">
        <canvas ref="canvas" /><span
          v-for="(box, index) in boxes"
          :key="index"
          class="knowledge-pdf-highlight"
          :style="{
            left: `${box.x}px`,
            top: `${box.y}px`,
            width: `${box.width}px`,
            height: `${box.height}px`,
          }"
        />
      </div>
    </div>
  </div>
</template>
