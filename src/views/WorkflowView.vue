<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  Plus,
  Edit,
  Delete,
  Refresh,
  Promotion,
  Check,
  Close,
} from "@element-plus/icons-vue";
import http from "../api";
import WorkflowDesigner from "../components/WorkflowDesigner.vue";
const route = useRoute(),
  kind = computed(() => route.meta.kind as string),
  rows = ref<any[]>([]),
  definitions = ref<any[]>([]),
  loading = ref(false),
  dialog = ref(false),
  editing = ref<any>(),
  form = reactive<any>({}),
  handleDialog = ref(false),
  task = ref<any>(),
  handleForm = reactive({ action: "APPROVE", comment: "" });
const title = computed(
  () =>
    (
      ({
        definitions: "流程定义",
        instances: "流程实例",
        tasks: "我的待办",
      }) as any
    )[kind.value],
);
const statusText: any = {
  RUNNING: "审批中",
  APPROVED: "已通过",
  REJECTED: "已驳回",
  PENDING: "待处理",
};
async function load() {
  loading.value = true;
  try {
    rows.value = (await http.get(`/workflow/${kind.value}`)) as any[];
    if (kind.value !== "definitions")
      definitions.value = (await http.get("/workflow/definitions")) as any[];
  } finally {
    loading.value = false;
  }
}
function defaults() {
  return kind.value === "definitions"
      ? {
        processKey: `approval_${Date.now()}`,
        name: "",
        description: "",
        enabled: true,
        bpmnXml: "",
        nodes: [{ name: "部门审批", assignee: "admin" }],
      }
    : { definitionId: null, businessTitle: "", businessData: { remark: "" } };
}
function open(row?: any) {
  editing.value = row;
  Object.keys(form).forEach((k) => delete form[k]);
  Object.assign(
    form,
    defaults(),
    row
      ? {
          ...row,
          processKey: row.process_key,
          bpmnXml: row.bpmn_xml || "",
        }
      : {},
  );
  dialog.value = true;
}
function addNode() {
  form.nodes.push({ name: "", assignee: "" });
}
function removeNode(i: number) {
  if (form.nodes.length > 1) form.nodes.splice(i, 1);
}
async function save() {
  if (kind.value === "definitions") {
    if (!form.name?.trim() || !form.processKey?.trim()) {
      ElMessage.warning("请填写流程名称和流程标识");
      return;
    }
    if (!form.nodes?.length) {
      ElMessage.warning("流程中至少需要一个用户审批任务");
      return;
    }
    editing.value
      ? await http.put(`/workflow/definitions/${editing.value.id}`, form)
      : await http.post("/workflow/definitions", form);
  } else await http.post("/workflow/instances", form);
  ElMessage.success(
    kind.value === "definitions" ? "流程定义已保存" : "流程已成功发起",
  );
  dialog.value = false;
  load();
}
async function remove(row: any) {
  await ElMessageBox.confirm(`确定删除流程“${row.name}”吗？`, "删除确认", {
    type: "warning",
  });
  await http.delete(`/workflow/definitions/${row.id}`);
  ElMessage.success("删除成功");
  load();
}
function handle(row: any, action: string) {
  task.value = row;
  handleForm.action = action;
  handleForm.comment = "";
  handleDialog.value = true;
}
async function submitHandle() {
  await http.post(`/workflow/tasks/${task.value.id}/handle`, handleForm);
  ElMessage.success(
    handleForm.action === "APPROVE" ? "审批已通过" : "审批已驳回",
  );
  handleDialog.value = false;
  load();
}
function tag(s: string) {
  return s === "APPROVED"
    ? "success"
    : s === "REJECTED"
      ? "danger"
      : s === "RUNNING" || s === "PENDING"
        ? "warning"
        : "info";
}
watch(kind, load);
onMounted(load);
</script>
<template>
  <div class="workflow-page">
    <el-card shadow="never" class="data-card"
      ><div class="table-toolbar">
        <b>{{ title }}列表</b><div>
        <el-button v-if="kind !== 'tasks'" type="primary" :icon="kind === 'definitions' ? Plus : Promotion" @click="open()">{{ kind === "definitions" ? "新建流程" : "发起流程" }}</el-button>
        <el-button :icon="Refresh" @click="load">刷新</el-button></div>
      </div>
      <el-table v-loading="loading" :data="rows" stripe
        ><template v-if="kind === 'definitions'"
          ><el-table-column
            prop="name"
            label="流程名称"
            min-width="180"
          /><el-table-column
            prop="process_key"
            label="流程标识"
            min-width="150"
          /><el-table-column
            prop="description"
            label="说明"
            min-width="220"
          /><el-table-column label="审批节点" min-width="260"
            ><template #default="{ row }"
              ><div class="node-chain">
                <template v-for="(n, i) in row.nodes" :key="i"
                  ><span>{{ n.name }} · {{ n.assignee }}</span
                  ><i v-if="Number(i) < row.nodes.length - 1">→</i></template
                >
              </div></template
            ></el-table-column
          ><el-table-column label="状态" width="90"
            ><template #default="{ row }"
              ><el-tag :type="row.enabled ? 'success' : 'info'">{{
                row.enabled ? "启用" : "停用"
              }}</el-tag></template
            ></el-table-column
          ><el-table-column label="操作" width="140" fixed="right"
            ><template #default="{ row }"
              ><el-button link type="primary" :icon="Edit" @click="open(row)"
                >流程设计</el-button
              ><el-button link type="danger" :icon="Delete" @click="remove(row)"
                >删除</el-button
              ></template
            ></el-table-column
          ></template
        ><template v-else-if="kind === 'instances'"
          ><el-table-column
            prop="business_title"
            label="业务标题"
            min-width="240"
          /><el-table-column
            prop="definition_name"
            label="所属流程"
            min-width="160"
          /><el-table-column
            prop="starter_username"
            label="发起人"
            width="110"
          /><el-table-column
            prop="current_node_name"
            label="当前节点"
            min-width="150"
          /><el-table-column label="流程状态" width="110"
            ><template #default="{ row }"
              ><el-tag :type="tag(row.status)">{{
                statusText[row.status] || row.status
              }}</el-tag></template
            ></el-table-column
          ><el-table-column prop="started_at" label="发起时间" width="190"
            ><template #default="{ row }">{{
              new Date(row.started_at).toLocaleString("zh-CN", {
                hour12: false,
              })
            }}</template></el-table-column
          ></template
        ><template v-else
          ><el-table-column
            prop="business_title"
            label="业务标题"
            min-width="220"
          /><el-table-column
            prop="definition_name"
            label="流程"
            min-width="150"
          /><el-table-column
            prop="node_name"
            label="审批节点"
            min-width="150"
          /><el-table-column
            prop="starter_username"
            label="发起人"
            width="110"
          /><el-table-column
            prop="assignee_username"
            label="审批人"
            width="110"
          /><el-table-column label="状态" width="100"
            ><template #default="{ row }"
              ><el-tag :type="tag(row.status)">{{
                statusText[row.status] || row.status
              }}</el-tag></template
            ></el-table-column
          ><el-table-column label="操作" width="150" fixed="right"
            ><template #default="{ row }"
              ><template v-if="row.status === 'PENDING'"
                ><el-button
                  link
                  type="success"
                  :icon="Check"
                  @click="handle(row, 'APPROVE')"
                  >通过</el-button
                ><el-button
                  link
                  type="danger"
                  :icon="Close"
                  @click="handle(row, 'REJECT')"
                  >驳回</el-button
                ></template
              ><span v-else>{{ row.comment || "已处理" }}</span></template
            ></el-table-column
          ></template
        ></el-table
      ><el-empty
        v-if="!loading && !rows.length"
        :description="
          kind === 'tasks' ? '当前没有待办任务' : '暂无数据'
        " /></el-card
    ><el-dialog
      v-model="dialog"
      :title="
        kind === 'definitions'
          ? editing
            ? '编辑流程定义'
            : '新建流程定义'
          : '发起审批流程'
      "
      :width="kind === 'definitions' ? undefined : '700px'"
      :fullscreen="kind === 'definitions'"
      :class="{ 'workflow-designer-dialog': kind === 'definitions' }"
      ><template v-if="kind === 'definitions'">
        <div class="designer-meta"><el-form :model="form" inline><el-form-item label="流程名称" required><el-input v-model="form.name" placeholder="请输入流程名称" /></el-form-item><el-form-item label="流程标识" required><el-input v-model="form.processKey" placeholder="例如 leave_approval" /></el-form-item><el-form-item label="流程说明"><el-input v-model="form.description" placeholder="请输入流程说明" /></el-form-item><el-form-item label="启用"><el-switch v-model="form.enabled" /></el-form-item></el-form></div>
        <WorkflowDesigner v-model="form.nodes" v-model:bpmn-xml="form.bpmnXml" />
      </template>
      <el-form v-else :model="form" label-position="top"
        ><template
          ><el-form-item label="选择流程" required
            ><el-select v-model="form.definitionId" style="width: 100%"
              ><el-option
                v-for="d in definitions.filter((x) => x.enabled)"
                :key="d.id"
                :label="d.name"
                :value="d.id" /></el-select></el-form-item
          ><el-form-item label="业务标题" required
            ><el-input
              v-model="form.businessTitle"
              placeholder="例如：张三 8 月请假申请" /></el-form-item
          ><el-form-item label="申请说明"
            ><el-input
              v-model="form.businessData.remark"
              type="textarea"
              :rows="5" /></el-form-item></template></el-form
      ><template #footer
        ><el-button @click="dialog = false">取消</el-button
        ><el-button type="primary" @click="save">确定提交</el-button></template
      ></el-dialog
    ><el-dialog
      v-model="handleDialog"
      :title="handleForm.action === 'APPROVE' ? '审批通过' : '审批驳回'"
      width="520px"
      ><el-input
        v-model="handleForm.comment"
        type="textarea"
        :rows="5"
        placeholder="请输入审批意见"
      /><template #footer
        ><el-button @click="handleDialog = false">取消</el-button
        ><el-button
          :type="handleForm.action === 'APPROVE' ? 'success' : 'danger'"
          @click="submitHandle"
          >确认{{
            handleForm.action === "APPROVE" ? "通过" : "驳回"
          }}</el-button
        ></template
      ></el-dialog
    >
  </div>
</template>
