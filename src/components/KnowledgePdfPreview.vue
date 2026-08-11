<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { ArrowLeft, ArrowRight, RefreshRight } from "@element-plus/icons-vue";
import { getDocument, GlobalWorkerOptions, Util, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

const props = defineProps<{ fileId: number | string; page?: number; highlightText?: string }>();
const canvas = ref<HTMLCanvasElement>();
const stage = ref<HTMLElement>();
const loading = ref(false), error = ref(""), totalPages = ref(0), currentPage = ref(1), boxes = ref<any[]>([]);
let documentProxy: PDFDocumentProxy | undefined;
let renderTask: any;

function headers(): Record<string, string> { const token = localStorage.getItem("fis_token"); return token ? { Authorization: `Bearer ${token}` } : {}; }
function normalize(value: string) { return (value || "").replace(/\s+/g, "").replace(/[​-‍﻿]/g, ""); }

async function loadDocument() {
  if (!props.fileId) return;
  loading.value = true; error.value = "";
  try {
    const response = await fetch(`/api/files/${props.fileId}/preview`, { headers: headers() });
    if (!response.ok) throw new Error("PDF 文件读取失败");
    const data = await response.arrayBuffer();
    documentProxy = await getDocument({ data }).promise;
    totalPages.value = documentProxy.numPages;
    await renderPage(Math.min(Math.max(Number(props.page || 1), 1), totalPages.value));
  } catch (e: any) { error.value = e?.message || "PDF 预览失败"; }
  finally { loading.value = false; }
}

async function renderPage(pageNumber: number) {
  if (!documentProxy || !canvas.value) return;
  currentPage.value = pageNumber;
  renderTask?.cancel?.();
  const page = await documentProxy.getPage(pageNumber);
  const containerWidth = stage.value?.clientWidth || 720;
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(1.55, Math.max(.65, (containerWidth - 36) / baseViewport.width));
  const viewport = page.getViewport({ scale });
  const target = canvas.value;
  const context = target.getContext("2d");
  if (!context) return;
  target.width = Math.floor(viewport.width); target.height = Math.floor(viewport.height);
  target.style.width = `${viewport.width}px`; target.style.height = `${viewport.height}px`;
  boxes.value = [];
  renderTask = page.render({ canvasContext: context, canvas: target, viewport });
  await renderTask.promise;
  const textContent = await page.getTextContent();
  const normalizedHighlight = normalize(props.highlightText || "");
  const tokens = normalizedHighlight.match(/[\p{Script=Han}]{2,}|[A-Za-z0-9][A-Za-z0-9._:/-]{3,}/gu) || [];
  const candidates: any[] = [];
  for (const item of textContent.items as any[]) {
    const text = normalize(item.str || "");
    if (!text) continue;
    const transform = Util.transform(viewport.transform, item.transform);
    const height = Math.max(12, Math.hypot(transform[2], transform[3]) || Math.abs(item.height * scale) || 12);
    candidates.push({ text, x: transform[4], y: transform[5] - height, width: Math.max(10, item.width * scale), height });
  }
  if (candidates.length) {
    const matched = tokens.length ? candidates.filter(item => tokens.some(token => item.text.includes(token.slice(0, Math.min(token.length, 10))))) : [];
    /* 匹配不到时不回退到首段，避免出现错误的假高亮。 */
    boxes.value = matched.slice(0, 3);
  }
  await nextTick();
  if (stage.value) stage.value.scrollTop = Math.max(0, (boxes.value[0]?.y || 0) - 100);
}

function changePage(delta: number) {
  const page = Math.min(Math.max(currentPage.value + delta, 1), totalPages.value);
  if (page !== currentPage.value) renderPage(page);
}
function reload() { loadDocument(); }
watch(() => [props.fileId, props.page, props.highlightText], loadDocument, { immediate: true });
onBeforeUnmount(() => { renderTask?.cancel?.(); (documentProxy as any)?.destroy?.(); });
</script>

<template>
  <div ref="stage" class="knowledge-pdf-preview">
    <div class="knowledge-pdf-toolbar"><span>第 {{ currentPage }} / {{ totalPages || "—" }} 页</span><div><el-button text :icon="ArrowLeft" :disabled="currentPage<=1" @click="changePage(-1)"/><el-button text :icon="ArrowRight" :disabled="currentPage>=totalPages" @click="changePage(1)"/><el-button text :icon="RefreshRight" @click="reload"/></div></div>
    <div v-loading="loading" class="knowledge-pdf-stage">
      <div v-if="error" class="knowledge-pdf-error">{{ error }}</div>
      <div v-else class="knowledge-pdf-canvas-wrap"><canvas ref="canvas"/><span v-for="(box,index) in boxes" :key="index" class="knowledge-pdf-highlight" :style="{left:`${box.x}px`,top:`${box.y}px`,width:`${box.width}px`,height:`${box.height}px`}"/></div>
    </div>
  </div>
</template>
