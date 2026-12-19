<script setup lang="ts">
/**
 * 知识库管理页面
 * 页面用途：维护“知识库集合”，并管理知识库下的文档及其父子切片。
 * 核心功能：左侧新建/编辑/删除/切换知识库；右侧上传文档、查看解析状态、
 * 重试失败文档、打开切片预览并在 PDF 原文中定位高亮文本。
 * 主要交互：挂载时加载知识库列表；切换选中的知识库时自动加载其文档列表。
 */
// 依赖导入：Vue 生命周期与响应式工具
import { onMounted, ref, watch } from "vue";
// 依赖导入：Element Plus 的消息提示与确认框
import { ElMessage, ElMessageBox } from "element-plus";
// 依赖导入：Element Plus 图标（删除、编辑、文件夹、新建、刷新、上传）
import {
  Delete,
  Edit,
  FolderOpened,
  Plus,
  Refresh,
  Upload,
} from "@element-plus/icons-vue";
// 依赖导入：统一封装的 HTTP 请求实例
import http from "../api";
// 依赖导入：PDF 预览组件，支持按页码跳转与文本高亮
import KnowledgePdfPreview from "../components/KnowledgePdfPreview.vue";

// 列表数据：知识库集合、当前知识库下的文档列表、当前文档的切片列表
const bases = ref<any[]>([]),
  documents = ref<any[]>([]),
  chunks = ref<any[]>([]);
// 当前选中的知识库 ID，以及三处列表的加载中状态
const selectedId = ref<number>(),
  loading = ref(false),
  documentLoading = ref(false),
  chunkLoading = ref(false);
// 弹窗与编辑状态：知识库表单弹窗显隐、切片预览弹窗显隐、正在编辑的知识库
const baseDialog = ref(false),
  chunkDialog = ref(false),
  editing = ref<any>();
// 隐藏的原生文件输入框引用，由“上传文档”按钮点击触发
const inputRef = ref<HTMLInputElement>();
// 知识库表单数据：名称、描述、访问范围（默认私有）
const form = ref({ name: "", description: "", permissionType: "PRIVATE" });
// 切片预览状态：当前查看切片的文档、PDF 预览目标文档/页码/高亮文本
const selectedDocument = ref<any>(),
  previewDocument = ref<any>(),
  previewPage = ref(1),
  previewText = ref("");

/**
 * 加载知识库集合列表
 * 副作用：更新 bases；若当前选中项已不存在则清空，若未选中且列表非空则默认选中第一个。
 */
async function loadBases() {
  // 开启加载遮罩
  loading.value = true;
  try {
    // 请求知识库列表接口
    bases.value = (await http.get("/knowledge/bases")) as any[];
    // 已选中的知识库被删除或不在返回结果中时，取消选中
    if (
      selectedId.value &&
      !bases.value.some((item) => Number(item.id) === Number(selectedId.value))
    )
      selectedId.value = undefined;
    // 没有任何选中项且列表非空时，默认选中第一个知识库
    if (!selectedId.value && bases.value.length)
      selectedId.value = Number(bases.value[0].id);
  } finally {
    // 无论成功失败都关闭加载遮罩
    loading.value = false;
  }
}
/**
 * 加载当前选中知识库下的文档列表
 * 副作用：更新 documents 与 documentLoading；未选中知识库时清空文档列表并直接返回。
 */
async function loadDocuments() {
  // 没有选中知识库时无需请求，直接清空文档列表
  if (!selectedId.value) {
    documents.value = [];
    return;
  }
  // 开启文档表格加载状态
  documentLoading.value = true;
  try {
    // 请求所选知识库的文档列表
    documents.value = (await http.get(
      `/knowledge/bases/${selectedId.value}/documents`
    )) as any[];
  } finally {
    // 请求结束后关闭加载状态
    documentLoading.value = false;
  }
}
/**
 * 打开新建或编辑知识库的表单弹窗
 * @param item 传入时表示编辑该知识库并回填表单；不传时表示新建
 */
function openBase(item?: any) {
  // 记录编辑对象（新建时为 undefined），用于区分保存时走 PUT 还是 POST
  editing.value = item;
  // 编辑时回填已有字段，新建时使用空名称/空描述/私有权限
  form.value = {
    name: item?.name || "",
    description: item?.description || "",
    permissionType: item?.permission_type || "PRIVATE",
  };
  baseDialog.value = true;
}
/**
 * 保存知识库表单
 * 校验：名称为空时提示并终止；编辑走 PUT 更新，新建走 POST 新增。
 * 副作用：关闭弹窗、刷新知识库列表并提示保存成功。
 */
async function saveBase() {
  // 必填校验：名称为空直接提示
  if (!form.value.name.trim()) return ElMessage.warning("请输入知识库名称");
  // 有编辑对象则更新，否则新增
  if (editing.value)
    await http.put(`/knowledge/bases/${editing.value.id}`, form.value);
  else await http.post("/knowledge/bases", form.value);
  // 提交成功后关闭弹窗并刷新列表
  baseDialog.value = false;
  await loadBases();
  ElMessage.success("知识库已保存");
}
/**
 * 删除知识库及其全部文档切片
 * @param item 待删除的知识库对象
 * 副作用：删除前弹出二次确认；若删除的是当前选中项则清空选中并刷新列表。
 */
async function removeBase(item: any) {
  // 二次确认，用户取消时抛出异常中断后续删除
  await ElMessageBox.confirm(
    `确定删除“${item.name}”及其全部文档切片吗？`,
    "删除知识库",
    { type: "warning" }
  );
  // 调用删除接口
  await http.delete(`/knowledge/bases/${item.id}`);
  // 删除的是当前选中知识库时，清空选中状态
  if (Number(selectedId.value) === Number(item.id))
    selectedId.value = undefined;
  // 刷新列表并提示成功
  await loadBases();
  ElMessage.success("知识库已删除");
}
/**
 * 上传用户选择的文档到当前知识库
 * @param event 原生文件输入框的 change 事件，从事件源读取首个文件
 * 副作用：以 multipart/form-data 提交，随后刷新文档列表与知识库列表（更新文档数）。
 */
async function uploadFile(event: Event) {
  // 取出本次选择的文件，并立即清空输入框以便重复选择同一文件
  const file = (event.target as HTMLInputElement).files?.[0];
  (event.target as HTMLInputElement).value = "";
  // 没有文件或没有选中知识库时不执行上传
  if (!file || !selectedId.value) return;
  // 构造表单数据上传文件
  const data = new FormData();
  data.append("file", file);
  await http.post(`/knowledge/bases/${selectedId.value}/documents`, data, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  // 上传成功后刷新文档列表与知识库列表（文档数量会变化）
  await loadDocuments();
  await loadBases();
  ElMessage.success("文件已上传，正在后台解析和向量化");
}
/**
 * 重新处理指定文档（重新加入后台解析与向量化队列）
 * @param item 文档对象
 * 副作用：提交后刷新文档列表以更新状态。
 */
async function reprocess(item: any) {
  // 调用重新处理接口并刷新文档状态
  await http.post(`/knowledge/documents/${item.id}/reprocess`);
  await loadDocuments();
  ElMessage.success("已重新加入处理队列");
}
/**
 * 打开文档的切片预览弹窗并加载全部切片
 * @param item 文档对象
 * 副作用：加载切片列表，并默认定位到第一个父块（若存在）所在页码与文本。
 */
async function openChunks(item: any) {
  // 记录当前预览的文档并打开弹窗，进入加载状态
  selectedDocument.value = item;
  chunkDialog.value = true;
  chunkLoading.value = true;
  try {
    // 请求该文档的全部切片
    chunks.value = (await http.get(
      `/knowledge/documents/${item.id}/chunks`
    )) as any[];
    // 优先选择第一个父块作为初始预览位置，否则取第一条切片
    const first =
      chunks.value.find((chunk) => chunk.chunk_type === "PARENT") ||
      chunks.value[0];
    // 有切片时同步右侧 PDF 预览的页码和高亮文本
    if (first)
      previewDocumentFile(item, first.page_number || 1, first.content || "");
  } finally {
    // 加载结束后关闭表格遮罩
    chunkLoading.value = false;
  }
}
/**
 * 设置右侧 PDF 预览的目标文档、页码和高亮文本
 * @param document 目标文档对象（需带 file_id）
 * @param page 要跳转的页码，默认第 1 页
 * @param text 要在 PDF 中高亮的文本，默认空
 */
function previewDocumentFile(document: any, page = 1, text = "") {
  // 同步更新预览所需的文档、页码与高亮文本
  previewDocument.value = document;
  previewPage.value = Number(page) || 1;
  previewText.value = text;
}
/**
 * 点击某条切片时，联动右侧 PDF 预览跳到该切片所在页并高亮其内容
 * @param chunk 切片对象
 */
function previewChunk(chunk: any) {
  // 仅在已打开文档的情况下更新预览
  if (selectedDocument.value)
    previewDocumentFile(
      selectedDocument.value,
      chunk.page_number || 1,
      chunk.content || ""
    );
}
/**
 * 将文档状态码映射为 el-tag 的 type 样式
 * @param status 文档状态（PENDING/PROCESSING/COMPLETED/FAILED）
 * @returns 成功/危险/警告/默认类型字符串
 */
function statusType(status: string) {
  // 已完成→success，失败→danger，处理中→warning，其余→info
  return status === "COMPLETED"
    ? "success"
    : status === "FAILED"
    ? "danger"
    : status === "PROCESSING"
    ? "warning"
    : "info";
}
/**
 * 将文档状态码翻译为中文展示文案
 * @param status 文档状态码
 * @returns 中文状态；未识别的状态码原样返回
 */
function statusText(status: string) {
  // 状态码到中文的字典映射
  return (
    (
      {
        PENDING: "待处理",
        PROCESSING: "处理中",
        COMPLETED: "已完成",
        FAILED: "失败",
      } as any
    )[status] || status
  );
}
/**
 * 将访问范围权限码翻译为中文展示文案
 * @param type 权限码（PRIVATE/DEPARTMENT/PUBLIC）
 * @returns 中文权限名称；未识别的权限码原样返回
 */
function permissionText(type: string) {
  // 权限码到中文的字典映射
  return (
    ({ PRIVATE: "私有", DEPARTMENT: "本部门", PUBLIC: "公开" } as any)[type] ||
    type
  );
}
/**
 * 将时间字符串格式化为中文本地时间
 * @param value 后端返回的时间字符串
 * @returns 格式化后的时间，空值返回占位符“—”
 */
function formatTime(value: string) {
  // 空值显示占位符，否则按 zh-CN 区域格式化
  return value ? new Date(value).toLocaleString("zh-CN") : "—";
}
// 生命周期：页面挂载后加载知识库列表
onMounted(loadBases);
// 监听选中的知识库 ID 变化，自动重新加载对应的文档列表
watch(selectedId, loadDocuments);
</script>

<template>
  <!-- 页面容器：主体为左右双栏网格布局，下方挂载知识库表单与切片预览两个弹窗 -->
  <div class="knowledge-page">
    <!-- 双栏布局：左栏为知识库集合列表，右栏为所选知识库的文档管理面板 -->
    <div class="knowledge-grid">
      <!-- 知识库集合卡片：展示知识库数量、刷新/新建按钮及可滚动的知识库列表 -->
      <el-card shadow="never" class="knowledge-base-list">
        <template #header
          ><div class="knowledge-card-header">
            <b>知识库集合</b>
            <div class="knowledge-card-actions">
              <el-tag size="small" effect="plain">{{ bases.length }} 个</el-tag
              ><el-button text :icon="Refresh" @click="loadBases" /><el-button
                text
                type="primary"
                :icon="Plus"
                @click="openBase()"
              />
            </div></div
        ></template>
        <!-- 知识库列表区域：加载中显示遮罩，每一项展示名称、访问范围与文档数量 -->
        <el-scrollbar v-loading="loading" class="knowledge-base-scroll">
          <!-- 知识库列表项：点击切换选中，右侧提供编辑与删除按钮（阻止冒泡避免切换） -->
          <button
            v-for="item in bases"
            :key="item.id"
            :class="[
              'knowledge-base-item',
              { active: Number(selectedId) === Number(item.id) },
            ]"
            @click="selectedId = Number(item.id)"
          >
            <span class="knowledge-base-icon"
              ><el-icon><FolderOpened /></el-icon></span
            ><span class="knowledge-base-info"
              ><b>{{ item.name }}</b
              ><small
                >{{ permissionText(item.permission_type) }} ·
                {{ item.document_count || 0 }} 份文档</small
              ></span
            >
            <span class="knowledge-base-actions"
              ><el-button
                text
                :icon="Edit"
                @click.stop="openBase(item)" /><el-button
                text
                type="danger"
                :icon="Delete"
                @click.stop="removeBase(item)"
            /></span>
          </button>
          <!-- 空状态：没有任何知识库且非加载中时展示 -->
          <el-empty
            v-if="!bases.length && !loading"
            description="暂无知识库"
            :image-size="70"
          />
        </el-scrollbar>
      </el-card>
      <!-- 文档管理卡片：头部展示当前知识库名称与上传入口，内容区展示文档解析状态表格 -->
      <el-card shadow="never" class="knowledge-document-panel">
        <template #header
          ><div class="knowledge-card-header">
            <div>
              <b>{{
                bases.find((item) => Number(item.id) === Number(selectedId))
                  ?.name || "选择一个知识库"
              }}</b
              ><span class="knowledge-subtitle">文档解析状态与父子切片</span>
            </div>
            <div>
              <input
                ref="inputRef"
                type="file"
                class="knowledge-file-input"
                accept=".md,.markdown,.txt,.pdf,.doc,.docx,.xls,.xlsx,.xlsm"
                @change="uploadFile"
              /><el-button
                type="primary"
                :icon="Upload"
                :disabled="!selectedId"
                @click="inputRef?.click()"
                >上传文档</el-button
              >
            </div>
          </div></template
        >
        <!-- 已选中知识库：显示说明提示与文档列表；未选中时在下方展示空状态提示 -->
        <div v-if="selectedId" class="knowledge-document-content">
          <!-- 解析流程说明：告知用户上传后由后台异步解析、切片和向量化 -->
          <el-alert
            title="上传后由后台异步完成 PDF/Word/Markdown/Excel 文本解析、父子切片和 Embedding 向量化；失败文档可重新处理。"
            type="info"
            :closable="false"
            show-icon
          />
          <!-- 文档表格：展示名称、解析状态、父子切片数量、错误信息、更新时间与操作 -->
          <el-table
            v-loading="documentLoading"
            :data="documents"
            row-key="id"
            class="knowledge-document-table"
          >
            <el-table-column
              prop="original_name"
              label="文档名称"
              min-width="220"
              show-overflow-tooltip
            />
            <!-- 解析状态列：按状态映射不同颜色的标签 -->
            <el-table-column label="状态" width="110"
              ><template #default="{ row }"
                ><el-tag :type="statusType(row.status)" effect="light" round>{{
                  statusText(row.status)
                }}</el-tag></template
              ></el-table-column
            >
            <!-- 切片数量列：同时展示子块与父块数量 -->
            <el-table-column label="切片" width="120"
              ><template #default="{ row }"
                >{{ row.child_chunk_total || 0 }} 子块 /
                {{ row.parent_chunk_total || 0 }} 父块</template
              ></el-table-column
            >
            <el-table-column
              prop="error_message"
              label="错误信息"
              min-width="180"
              show-overflow-tooltip
            />
            <!-- 更新时间列：格式化为中文本地时间 -->
            <el-table-column label="更新时间" width="170"
              ><template #default="{ row }">{{
                formatTime(row.updated_at)
              }}</template></el-table-column
            >
            <!-- 操作列：切片预览（有子块时可用）与失败文档的重试入口 -->
            <el-table-column label="操作" width="150" fixed="right"
              ><template #default="{ row }"
                ><el-button
                  link
                  type="primary"
                  :disabled="!row.child_chunk_total"
                  @click="openChunks(row)"
                  >切片预览</el-button
                ><el-button
                  v-if="row.status === 'FAILED'"
                  link
                  type="warning"
                  @click="reprocess(row)"
                  >重试</el-button
                ></template
              ></el-table-column
            >
          </el-table>
          <!-- 空状态：当前知识库还没有任何文档时引导上传 -->
          <el-empty
            v-if="!documents.length && !documentLoading"
            description="请上传第一份知识库文档"
          />
        </div>
        <el-empty v-else description="请先选择或新建知识库" />
      </el-card>
    </div>
    <!-- 新建/编辑知识库弹窗：表单包含名称、描述和访问范围 -->
    <el-dialog
      v-model="baseDialog"
      :title="editing ? '编辑知识库' : '新建知识库'"
      width="520px"
      destroy-on-close
    >
      <!-- 知识库表单：名称必填，描述为多行文本，访问范围可选私有/本部门/公开 -->
      <el-form label-position="top"
        ><el-form-item label="名称" required
          ><el-input
            v-model="form.name"
            maxlength="120"
            show-word-limit /></el-form-item
        ><el-form-item label="描述"
          ><el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit /></el-form-item
        ><el-form-item label="访问范围"
          ><el-select v-model="form.permissionType" style="width: 100%"
            ><el-option label="私有（仅创建人）" value="PRIVATE" /><el-option
              label="本部门可见"
              value="DEPARTMENT" /><el-option
              label="全员公开"
              value="PUBLIC" /></el-select></el-form-item
      ></el-form>
      <!-- 弹窗底部按钮：取消关闭弹窗，保存提交表单 -->
      <template #footer
        ><el-button @click="baseDialog = false">取消</el-button
        ><el-button type="primary" @click="saveBase">保存</el-button></template
      >
    </el-dialog>
    <!-- 切片预览弹窗：左侧切片列表 + 右侧 PDF 原文预览联动 -->
    <el-dialog
      v-model="chunkDialog"
      class="chunk-preview-dialog"
      :title="`${selectedDocument?.original_name || '文档'} · 切片预览`"
      width="1400px"
      top="3vh"
      destroy-on-close
    >
      <!-- 弹窗主体：左右分栏，左侧切片表格，右侧 PDF 预览 -->
      <div class="chunk-preview-layout">
        <!-- 左侧切片列表区 -->
        <section class="chunk-preview-list">
          <!-- 操作提示：说明点击切片可联动 PDF 跳页并高亮文本 -->
          <div class="chunk-preview-tip">
            点击任意切片，右侧 PDF 将自动跳转到对应页并标出匹配文本。
          </div>
          <!-- 切片表格：点击任意行触发右侧 PDF 定位，展示序号、类型、页码、Token 与文本 -->
          <el-table
            v-loading="chunkLoading"
            :data="chunks"
            max-height="680"
            highlight-current-row
            @row-click="previewChunk"
            ><el-table-column
              prop="chunk_index"
              label="#"
              width="55" /><el-table-column label="类型" width="78"
              ><template #default="{ row }"
                ><el-tag
                  size="small"
                  :type="row.chunk_type === 'PARENT' ? 'primary' : 'info'"
                  >{{ row.chunk_type === "PARENT" ? "父块" : "子块" }}</el-tag
                ></template
              ></el-table-column
            ><el-table-column
              prop="page_number"
              label="页码"
              width="60" /><el-table-column
              prop="token_count"
              label="Token"
              width="70" /><el-table-column
              prop="content"
              label="文本内容"
              min-width="450"
              show-overflow-tooltip
          /></el-table>
        </section>
        <!-- 右侧 PDF 预览区：根据 file_id、页码与高亮文本渲染原文 -->
        <section class="chunk-preview-pdf">
          <KnowledgePdfPreview
            v-if="previewDocument"
            :file-id="previewDocument.file_id"
            :page="previewPage"
            :highlight-text="previewText"
          />
        </section>
      </div>
    </el-dialog>
  </div>
</template>
