<script setup lang="ts">
/**
 * 文件管理页面
 * 页面用途：集中管理上传到系统的各类文件（文档、图片、音视频等）。
 * 核心功能：按关键字搜索文件、上传文件、预览文件、下载文件与删除文件。
 * 主要交互：挂载时加载文件列表；上传成功后自动打开预览；双击行或点击文件名也可预览。
 */
// 依赖导入：Vue 生命周期与响应式工具
import { onMounted, ref } from "vue";
// 依赖导入：axios 用于下载文件（需以 blob 形式获取并手动携带令牌）
import axios from "axios";
// 依赖导入：Element Plus 的消息提示与确认框
import { ElMessage, ElMessageBox } from "element-plus";
// 依赖导入：Element Plus 图标（删除、下载、文件、刷新、搜索、上传、预览）
import {
  Delete,
  Download,
  Files,
  Refresh,
  Search,
  Upload,
  View,
} from "@element-plus/icons-vue";
// 依赖导入：统一封装的 HTTP 请求实例
import http from "../api";
// 依赖导入：通用文件预览组件，支持图片/PDF/Office/音视频等多种类型
import UniversalFilePreview from "../components/UniversalFilePreview.vue";

// 列表与查询状态：文件列表、搜索关键字、列表加载中、上传中
const rows = ref<any[]>([]),
  keyword = ref(""),
  loading = ref(false),
  uploading = ref(false);
// 预览弹窗状态：弹窗显隐与当前预览的文件对象
const previewVisible = ref(false),
  previewFile = ref<any>();
// 上传组件允许选择的文件扩展名白名单（文本、图片、Office、音视频等）
const accepted =
  ".md,.markdown,.txt,.pdf,.png,.jpg,.jpeg,.gif,.webp,.bmp,.doc,.docx,.xls,.xlsx,.xlsm,.ppt,.pptx,.csv,.json,.xml,.yaml,.yml,.mp3,.wav,.ogg,.mp4,.webm,.mov";
/**
 * 将字节数格式化为人类可读的文件大小
 * @param value 文件字节数
 * @returns 带 B/KB/MB/GB 单位的字符串
 */
function bytes(value: number) {
  // 按字节、KB、MB、GB 逐级换算并保留合适的小数位
  if (value < 1024) return `${value} B`;
  if (value < 1048576) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1073741824) return `${(value / 1048576).toFixed(1)} MB`;
  return `${(value / 1073741824).toFixed(2)} GB`;
}
/**
 * 打开指定文件的预览弹窗
 * @param row 文件列表项（需含 id 等字段）
 */
function preview(row: any) {
  // 记录待预览文件并显示预览弹窗
  previewFile.value = row;
  previewVisible.value = true;
}
/**
 * 加载文件列表（按当前关键字模糊查询）
 * 副作用：更新 rows 与 loading 状态。
 */
async function load() {
  // 开启表格加载遮罩
  loading.value = true;
  try {
    // 携带关键字参数请求文件列表接口
    rows.value = (await http.get("/files", {
      params: { keyword: keyword.value },
    })) as any[];
  } finally {
    // 请求结束后关闭加载遮罩
    loading.value = false;
  }
}
/**
 * 自定义上传实现，供 el-upload 的 http-request 调用
 * @param option el-upload 提供的参数，含待上传文件 file 及成功/失败回调
 * 副作用：上传成功后刷新列表，并自动打开新文件的预览弹窗。
 */
async function upload(option: any) {
  // 标记上传中状态（按钮展示 loading）
  uploading.value = true;
  try {
    // 以 FormData 形式提交文件
    const data = new FormData();
    data.append("file", option.file);
    const saved: any = await http.post("/files", data);
    ElMessage.success("文件上传成功，正在打开预览");
    // 通知 el-upload 上传成功
    option.onSuccess(saved);
    // 刷新列表并在其中找到新文件，自动打开预览
    await load();
    const row = rows.value.find((item) => Number(item.id) === Number(saved.id));
    if (row) preview(row);
  } catch (error) {
    // 上传失败时通知 el-upload 组件
    option.onError(error);
  } finally {
    // 结束上传中状态
    uploading.value = false;
  }
}
/**
 * 下载指定文件到本地
 * @param row 文件列表项（需含 id 与 original_name）
 * 副作用：创建临时对象 URL 并通过 a 标签触发浏览器下载，随后释放 URL。
 */
async function download(row: any) {
  // 以 blob 形式请求下载接口，并手动携带登录令牌
  const response = await axios.get(`/api/files/${row.id}/download`, {
    responseType: "blob",
    headers: { Authorization: `Bearer ${localStorage.getItem("fis_token")}` },
  });
  // 生成临时下载链接，用 a 标签模拟点击触发浏览器下载
  const url = URL.createObjectURL(response.data),
    link = document.createElement("a");
  link.href = url;
  link.download = row.original_name;
  link.click();
  // 延迟释放对象 URL，避免下载尚未开始就被回收
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/**
 * 删除指定文件
 * @param row 文件列表项
 * 副作用：删除前弹出确认框，删除成功后提示并刷新列表。
 */
async function remove(row: any) {
  // 二次确认，用户取消时会中断删除
  await ElMessageBox.confirm(
    `确定删除文件“${row.original_name}”吗？`,
    "删除确认",
    { type: "warning" }
  );
  // 调用删除接口，成功后提示并刷新列表
  await http.delete(`/files/${row.id}`);
  ElMessage.success("删除成功");
  load();
}
// 生命周期：页面挂载后加载文件列表
onMounted(load);
</script>

<template>
  <!-- 文件管理页容器：包含文件列表卡片与底部的通用文件预览弹窗 -->
  <div class="file-page">
    <!-- 文件列表卡片：顶部为搜索/操作工具栏，下方为文件表格与空状态 -->
    <el-card shadow="never" class="data-card">
      <!-- 工具栏：左侧关键字搜索框，右侧查询/重置/上传按钮 -->
      <div class="table-toolbar">
        <!-- 搜索输入框：输入文件名关键字，回车触发查询 -->
        <el-input
          v-model="keyword"
          class="table-search"
          clearable
          :prefix-icon="Search"
          placeholder="搜索文件名称"
          @keyup.enter="load"
        />
        <div>
          <!-- 查询按钮：按当前关键字刷新列表 -->
          <el-button type="primary" :icon="Search" @click="load">查询</el-button
          ><el-button
            :icon="Refresh"
            @click="
              keyword = '';
              load();
            "
            >重置</el-button
          ><el-upload
            class="toolbar-upload"
            :show-file-list="false"
            :http-request="upload"
            :accept="accepted"
            ><el-button type="primary" :icon="Upload" :loading="uploading"
              >上传文件</el-button
            ></el-upload
          >
        </div>
      </div>
      <!-- 文件表格：加载中显示遮罩，支持双击行打开预览 -->
      <el-table v-loading="loading" :data="rows" stripe @row-dblclick="preview">
        <!-- 文件列：展示文件图标、名称与内容类型，点击名称可预览 -->
        <el-table-column label="文件" min-width="280"
          ><template #default="{ row }"
            ><div
              class="file-name file-preview-link"
              title="点击预览"
              @click="preview(row)"
            >
              <span
                ><el-icon><Files /></el-icon
              ></span>
              <div>
                <b>{{ row.original_name }}</b
                ><small>{{ row.content_type || "未知类型" }}</small>
              </div>
            </div></template
          ></el-table-column
        >
        <!-- 存储方式列：区分 MinIO/S3 对象存储与本地存储 -->
        <el-table-column label="存储方式" width="120"
          ><template #default="{ row }"
            ><el-tag
              :type="row.storage_type === 'MINIO' ? 'warning' : 'primary'"
              effect="light"
              >{{
                row.storage_type === "MINIO" ? "MinIO / S3" : "本地存储"
              }}</el-tag
            ></template
          ></el-table-column
        >
        <!-- 上传人列：直接展示后端返回的上传人姓名 -->
        <el-table-column prop="uploader_name" label="上传人" width="120" />
        <!-- 文件大小列：将字节数格式化为可读单位 -->
        <el-table-column label="文件大小" width="120"
          ><template #default="{ row }">{{
            bytes(row.size_bytes)
          }}</template></el-table-column
        >
        <!-- 上传时间列：按中文区域格式化为 24 小时制时间 -->
        <el-table-column prop="created_at" label="上传时间" width="190"
          ><template #default="{ row }">{{
            new Date(row.created_at).toLocaleString("zh-CN", { hour12: false })
          }}</template></el-table-column
        >
        <!-- 操作列：预览、下载、删除三个针对单行文件的操作 -->
        <el-table-column label="操作" width="210" fixed="right"
          ><template #default="{ row }"
            ><el-button link type="primary" :icon="View" @click="preview(row)"
              >预览</el-button
            ><el-button
              link
              type="primary"
              :icon="Download"
              @click="download(row)"
              >下载</el-button
            ><el-button link type="danger" :icon="Delete" @click="remove(row)"
              >删除</el-button
            ></template
          ></el-table-column
        >
      </el-table>
      <!-- 空状态：非加载且无数据时提示上传 -->
      <el-empty
        v-if="!loading && !rows.length"
        description="暂无文件，点击右上角上传"
      />
    </el-card>
    <!-- 通用文件预览弹窗：根据所选文件 ID 拼接原文预览与 Office 转 PDF 地址 -->
    <UniversalFilePreview
      v-model="previewVisible"
      :file="previewFile"
      :source-url="previewFile ? `/api/files/${previewFile.id}/preview` : ''"
      :office-pdf-url="
        previewFile ? `/api/files/${previewFile.id}/preview-pdf` : ''
      "
    />
  </div>
</template>
