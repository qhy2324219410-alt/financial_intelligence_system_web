<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Delete, Edit, FolderOpened, Plus, Refresh, Upload } from "@element-plus/icons-vue";
import http from "../api";
import KnowledgePdfPreview from "../components/KnowledgePdfPreview.vue";

const bases = ref<any[]>([]), documents = ref<any[]>([]), chunks = ref<any[]>([]);
const selectedId = ref<number>(), loading = ref(false), documentLoading = ref(false), chunkLoading = ref(false);
const baseDialog = ref(false), chunkDialog = ref(false), editing = ref<any>();
const inputRef = ref<HTMLInputElement>();
const form = ref({ name: "", description: "", permissionType: "PRIVATE" });
const selectedDocument = ref<any>(), previewDocument = ref<any>(), previewPage = ref(1), previewText = ref("");

async function loadBases() {
  loading.value = true;
  try {
    bases.value = await http.get("/knowledge/bases") as any[];
    if (selectedId.value && !bases.value.some(item => Number(item.id) === Number(selectedId.value))) selectedId.value = undefined;
    if (!selectedId.value && bases.value.length) selectedId.value = Number(bases.value[0].id);
  } finally { loading.value = false; }
}
async function loadDocuments() {
  if (!selectedId.value) { documents.value = []; return; }
  documentLoading.value = true;
  try { documents.value = await http.get(`/knowledge/bases/${selectedId.value}/documents`) as any[]; }
  finally { documentLoading.value = false; }
}
function openBase(item?: any) {
  editing.value = item;
  form.value = { name: item?.name || "", description: item?.description || "", permissionType: item?.permission_type || "PRIVATE" };
  baseDialog.value = true;
}
async function saveBase() {
  if (!form.value.name.trim()) return ElMessage.warning("请输入知识库名称");
  if (editing.value) await http.put(`/knowledge/bases/${editing.value.id}`, form.value);
  else await http.post("/knowledge/bases", form.value);
  baseDialog.value = false; await loadBases(); ElMessage.success("知识库已保存");
}
async function removeBase(item: any) {
  await ElMessageBox.confirm(`确定删除“${item.name}”及其全部文档切片吗？`, "删除知识库", { type: "warning" });
  await http.delete(`/knowledge/bases/${item.id}`);
  if (Number(selectedId.value) === Number(item.id)) selectedId.value = undefined;
  await loadBases(); ElMessage.success("知识库已删除");
}
async function uploadFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  (event.target as HTMLInputElement).value = "";
  if (!file || !selectedId.value) return;
  const data = new FormData(); data.append("file", file);
  await http.post(`/knowledge/bases/${selectedId.value}/documents`, data, { headers: { "Content-Type": "multipart/form-data" } });
  await loadDocuments(); await loadBases(); ElMessage.success("文件已上传，正在后台解析和向量化");
}
async function reprocess(item: any) { await http.post(`/knowledge/documents/${item.id}/reprocess`); await loadDocuments(); ElMessage.success("已重新加入处理队列"); }
async function openChunks(item: any) {
  selectedDocument.value = item; chunkDialog.value = true; chunkLoading.value = true;
  try {
    chunks.value = await http.get(`/knowledge/documents/${item.id}/chunks`) as any[];
    const first = chunks.value.find(chunk => chunk.chunk_type === "PARENT") || chunks.value[0];
    if (first) previewDocumentFile(item, first.page_number || 1, first.content || "");
  }
  finally { chunkLoading.value = false; }
}
function previewDocumentFile(document: any, page = 1, text = "") {
  previewDocument.value = document; previewPage.value = Number(page) || 1; previewText.value = text;
}
function previewChunk(chunk: any) {
  if (selectedDocument.value) previewDocumentFile(selectedDocument.value, chunk.page_number || 1, chunk.content || "");
}
function statusType(status: string) { return status === "COMPLETED" ? "success" : status === "FAILED" ? "danger" : status === "PROCESSING" ? "warning" : "info"; }
function statusText(status: string) { return ({ PENDING: "待处理", PROCESSING: "处理中", COMPLETED: "已完成", FAILED: "失败" } as any)[status] || status; }
function permissionText(type: string) { return ({ PRIVATE: "私有", DEPARTMENT: "本部门", PUBLIC: "公开" } as any)[type] || type; }
function formatTime(value: string) { return value ? new Date(value).toLocaleString("zh-CN") : "—"; }
onMounted(loadBases);
watch(selectedId, loadDocuments);
</script>

<template>
  <div class="knowledge-page">
    <div class="knowledge-grid">
      <el-card shadow="never" class="knowledge-base-list">
        <template #header><div class="knowledge-card-header"><b>知识库集合</b><div class="knowledge-card-actions"><el-tag size="small" effect="plain">{{ bases.length }} 个</el-tag><el-button text :icon="Refresh" @click="loadBases"/><el-button text type="primary" :icon="Plus" @click="openBase()"/></div></div></template>
        <el-scrollbar v-loading="loading" class="knowledge-base-scroll">
          <button v-for="item in bases" :key="item.id" :class="['knowledge-base-item',{active:Number(selectedId)===Number(item.id)}]" @click="selectedId=Number(item.id)">
            <span class="knowledge-base-icon"><el-icon><FolderOpened/></el-icon></span><span class="knowledge-base-info"><b>{{ item.name }}</b><small>{{ permissionText(item.permission_type) }} · {{ item.document_count || 0 }} 份文档</small></span>
            <span class="knowledge-base-actions"><el-button text :icon="Edit" @click.stop="openBase(item)"/><el-button text type="danger" :icon="Delete" @click.stop="removeBase(item)"/></span>
          </button>
          <el-empty v-if="!bases.length&&!loading" description="暂无知识库" :image-size="70" />
        </el-scrollbar>
      </el-card>
      <el-card shadow="never" class="knowledge-document-panel">
        <template #header><div class="knowledge-card-header"><div><b>{{ bases.find(item => Number(item.id)===Number(selectedId))?.name || "选择一个知识库" }}</b><span class="knowledge-subtitle">文档解析状态与父子切片</span></div><div><input ref="inputRef" type="file" class="knowledge-file-input" accept=".md,.markdown,.txt,.pdf,.doc,.docx,.xls,.xlsx,.xlsm" @change="uploadFile"/><el-button type="primary" :icon="Upload" :disabled="!selectedId" @click="inputRef?.click()">上传文档</el-button></div></div></template>
        <div v-if="selectedId" class="knowledge-document-content">
          <el-alert title="上传后由后台异步完成 PDF/Word/Markdown/Excel 文本解析、父子切片和 Embedding 向量化；失败文档可重新处理。" type="info" :closable="false" show-icon />
          <el-table v-loading="documentLoading" :data="documents" row-key="id" class="knowledge-document-table">
            <el-table-column prop="original_name" label="文档名称" min-width="220" show-overflow-tooltip />
            <el-table-column label="状态" width="110"><template #default="{row}"><el-tag :type="statusType(row.status)" effect="light" round>{{ statusText(row.status) }}</el-tag></template></el-table-column>
            <el-table-column label="切片" width="120"><template #default="{row}">{{ row.child_chunk_total || 0 }} 子块 / {{ row.parent_chunk_total || 0 }} 父块</template></el-table-column>
            <el-table-column prop="error_message" label="错误信息" min-width="180" show-overflow-tooltip />
            <el-table-column label="更新时间" width="170"><template #default="{row}">{{ formatTime(row.updated_at) }}</template></el-table-column>
            <el-table-column label="操作" width="150" fixed="right"><template #default="{row}"><el-button link type="primary" :disabled="!row.child_chunk_total" @click="openChunks(row)">切片预览</el-button><el-button v-if="row.status==='FAILED'" link type="warning" @click="reprocess(row)">重试</el-button></template></el-table-column>
          </el-table>
          <el-empty v-if="!documents.length&&!documentLoading" description="请上传第一份知识库文档" />
        </div>
        <el-empty v-else description="请先选择或新建知识库" />
      </el-card>
    </div>
    <el-dialog v-model="baseDialog" :title="editing ? '编辑知识库' : '新建知识库'" width="520px" destroy-on-close>
      <el-form label-position="top"><el-form-item label="名称" required><el-input v-model="form.name" maxlength="120" show-word-limit /></el-form-item><el-form-item label="描述"><el-input v-model="form.description" type="textarea" :rows="3" maxlength="500" show-word-limit /></el-form-item><el-form-item label="访问范围"><el-select v-model="form.permissionType" style="width:100%"><el-option label="私有（仅创建人）" value="PRIVATE"/><el-option label="本部门可见" value="DEPARTMENT"/><el-option label="全员公开" value="PUBLIC"/></el-select></el-form-item></el-form>
      <template #footer><el-button @click="baseDialog=false">取消</el-button><el-button type="primary" @click="saveBase">保存</el-button></template>
    </el-dialog>
    <el-dialog v-model="chunkDialog" class="chunk-preview-dialog" :title="`${selectedDocument?.original_name || '文档'} · 切片预览`" width="1400px" top="3vh" destroy-on-close>
      <div class="chunk-preview-layout"><section class="chunk-preview-list"><div class="chunk-preview-tip">点击任意切片，右侧 PDF 将自动跳转到对应页并标出匹配文本。</div><el-table v-loading="chunkLoading" :data="chunks" max-height="680" highlight-current-row @row-click="previewChunk"><el-table-column prop="chunk_index" label="#" width="55"/><el-table-column label="类型" width="78"><template #default="{row}"><el-tag size="small" :type="row.chunk_type==='PARENT'?'primary':'info'">{{ row.chunk_type==='PARENT'?'父块':'子块' }}</el-tag></template></el-table-column><el-table-column prop="page_number" label="页码" width="60"/><el-table-column prop="token_count" label="Token" width="70"/><el-table-column prop="content" label="文本内容" min-width="450" show-overflow-tooltip/></el-table></section><section class="chunk-preview-pdf"><KnowledgePdfPreview v-if="previewDocument" :file-id="previewDocument.file_id" :page="previewPage" :highlight-text="previewText" /></section></div>
    </el-dialog>
  </div>
</template>
