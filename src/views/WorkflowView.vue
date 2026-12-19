<script setup lang="ts">
/**
 * WorkflowView 工作流页面组件
 * 通过路由 meta.kind 复用同一页面展示三类工作流数据：
 * - definitions：流程定义列表，可新建/编辑（全屏弹窗内嵌 WorkflowDesigner 设计器）、删除
 * - instances：流程实例列表，可发起新的审批流程并查看状态
 * - tasks：我的待办列表，可对待处理任务执行通过/驳回审批
 */
// 导入 Vue 组合式 API：computed 计算属性、onMounted 挂载钩子、reactive 响应式对象、ref 响应式引用、watch 侦听器
import { computed, onMounted, reactive, ref, watch } from "vue";
// 导入路由钩子，用于读取当前路由 meta 中的 kind 参数
import { useRoute } from "vue-router";
// 导入 Element Plus 的消息提示与确认框
import { ElMessage, ElMessageBox } from "element-plus";
// 导入 Element Plus 图标：新增、编辑、删除、刷新、发起、通过、驳回
import {
  Plus,
  Edit,
  Delete,
  Refresh,
  Promotion,
  Check,
  Close,
} from "@element-plus/icons-vue";
// 导入封装好的 HTTP 请求实例
import http from "../api";
// 导入 BPMN 工作流设计器组件
import WorkflowDesigner from "../components/WorkflowDesigner.vue";
// 页面状态定义：
// route 当前路由；kind 当前页面类型（definitions / instances / tasks）
// rows 当前列表数据；definitions 可用的流程定义列表（发起流程时供下拉选择）
// loading 表格加载状态；dialog 新建/发起弹窗开关；editing 正在编辑的行；form 新建/发起表单
// handleDialog 审批弹窗开关；task 当前正在审批的任务；handleForm 审批表单（动作与审批意见）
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
// 页面标题：根据 kind 映射为“流程定义 / 流程实例 / 我的待办”
const title = computed(
  () =>
    ((
      {
        definitions: "流程定义",
        instances: "流程实例",
        tasks: "我的待办",
      } as any
    )[kind.value])
);
// 流程/任务状态到中文文案的映射表
const statusText: any = {
  RUNNING: "审批中",
  APPROVED: "已通过",
  REJECTED: "已驳回",
  PENDING: "待处理",
};
// 加载当前页面的列表数据；非“流程定义”页还需额外拉取可用的流程定义供发起时选择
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
// 返回新建/发起表单的默认值（流程定义：含默认流程标识与一个默认审批节点；发起流程：含流程定义 ID、业务标题、申请说明）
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
/**
 * 打开新建/发起弹窗
 * @param row 传入行数据时为编辑该行（流程定义场景），不传则为新建/发起
 */
function open(row?: any) {
  editing.value = row;
  // 清空旧表单字段，再合并默认值与当前行数据（把后端下划线字段映射为表单驼峰字段）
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
      : {}
  );
  dialog.value = true;
}
// 在表单的审批节点列表末尾追加一个空节点（保留的辅助方法）
function addNode() {
  form.nodes.push({ name: "", assignee: "" });
}
/**
 * 删除表单中指定下标的审批节点（至少保留一个节点）
 * @param i 节点下标
 */
function removeNode(i: number) {
  if (form.nodes.length > 1) form.nodes.splice(i, 1);
}
// 保存表单：流程定义页做必填校验后按是否编辑执行 POST/PUT；其他页面则提交发起流程请求；成功后提示、关闭弹窗并刷新列表
async function save() {
  if (kind.value === "definitions") {
    // 校验流程名称与流程标识必填
    if (!form.name?.trim() || !form.processKey?.trim()) {
      ElMessage.warning("请填写流程名称和流程标识");
      return;
    }
    // 至少需要一个用户审批任务
    if (!form.nodes?.length) {
      ElMessage.warning("流程中至少需要一个用户审批任务");
      return;
    }
    editing.value
      ? await http.put(`/workflow/definitions/${editing.value.id}`, form)
      : await http.post("/workflow/definitions", form);
  } else await http.post("/workflow/instances", form);
  ElMessage.success(
    kind.value === "definitions" ? "流程定义已保存" : "流程已成功发起"
  );
  dialog.value = false;
  load();
}
/**
 * 删除流程定义（先二次确认，再调用删除接口并刷新列表）
 * @param row 要删除的流程定义行
 */
async function remove(row: any) {
  await ElMessageBox.confirm(`确定删除流程“${row.name}”吗？`, "删除确认", {
    type: "warning",
  });
  await http.delete(`/workflow/definitions/${row.id}`);
  ElMessage.success("删除成功");
  load();
}
/**
 * 打开审批处理弹窗
 * @param row 待审批的任务行
 * @param action 审批动作：APPROVE 通过 / REJECT 驳回
 */
function handle(row: any, action: string) {
  task.value = row;
  handleForm.action = action;
  handleForm.comment = "";
  handleDialog.value = true;
}
// 提交审批处理（通过/驳回 + 审批意见），成功后提示、关闭弹窗并刷新待办列表
async function submitHandle() {
  await http.post(`/workflow/tasks/${task.value.id}/handle`, handleForm);
  ElMessage.success(
    handleForm.action === "APPROVE" ? "审批已通过" : "审批已驳回"
  );
  handleDialog.value = false;
  load();
}
/**
 * 将流程/任务状态映射为 Element Plus 标签颜色类型
 * @param s 状态码（APPROVED/REJECTED/RUNNING/PENDING 等）
 * @returns 标签类型：success / danger / warning / info
 */
function tag(s: string) {
  return s === "APPROVED"
    ? "success"
    : s === "REJECTED"
    ? "danger"
    : s === "RUNNING" || s === "PENDING"
    ? "warning"
    : "info";
}
// 路由切换导致 kind 变化时重新加载对应列表
watch(kind, load);
// 组件挂载时首次加载数据
onMounted(load);
</script>
<template>
  <!-- 工作流页面容器：包含数据列表卡片与两个弹窗（新建/发起、审批处理） -->
  <div class="workflow-page">
    <!-- 数据列表卡片 -->
    <el-card shadow="never" class="data-card"
      ><div class="table-toolbar">
        <!-- 表格工具栏：标题、新建/发起按钮（待办页不显示）与刷新按钮 -->
        <b>{{ title }}列表</b>
        <div>
          <el-button
            v-if="kind !== 'tasks'"
            type="primary"
            :icon="kind === 'definitions' ? Plus : Promotion"
            @click="open()"
            >{{ kind === "definitions" ? "新建流程" : "发起流程" }}</el-button
          >
          <el-button :icon="Refresh" @click="load">刷新</el-button>
        </div>
      </div>
      <!-- 数据表格：按页面类型（流程定义 / 流程实例 / 我的待办）渲染不同列 -->
      <el-table v-loading="loading" :data="rows" stripe
        ><template v-if="kind === 'definitions'"
          ><!-- 流程定义列：流程名称、标识、说明、审批节点链、启用状态与操作 -->
          <el-table-column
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
          ><!-- 流程实例列：业务标题、所属流程、发起人、当前节点、流程状态与发起时间 -->
          <el-table-column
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
          ><!-- 我的待办列：业务标题、流程、审批节点、发起人、审批人、状态与审批操作 -->
          <el-table-column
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
      ><!-- 无数据时的空状态提示 -->
      <el-empty
        v-if="!loading && !rows.length"
        :description="
          kind === 'tasks' ? '当前没有待办任务' : '暂无数据'
        " /></el-card
    ><!-- 新建/编辑流程定义 或 发起流程 弹窗 -->
    <el-dialog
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
      ><!-- 流程定义模式：全屏弹窗内配置基础信息并使用 BPMN 设计器设计流程 -->
      <template v-if="kind === 'definitions'">
        <!-- 流程基础信息表单：流程名称、流程标识、流程说明、启用开关 -->
        <div class="designer-meta">
          <el-form :model="form" inline
            ><el-form-item label="流程名称" required
              ><el-input
                v-model="form.name"
                placeholder="请输入流程名称" /></el-form-item
            ><el-form-item label="流程标识" required
              ><el-input
                v-model="form.processKey"
                placeholder="例如 leave_approval" /></el-form-item
            ><el-form-item label="流程说明"
              ><el-input
                v-model="form.description"
                placeholder="请输入流程说明" /></el-form-item
            ><el-form-item label="启用"
              ><el-switch v-model="form.enabled" /></el-form-item
          ></el-form>
        </div>
        <!-- BPMN 流程设计器：双向绑定审批节点数组（form.nodes）与 BPMN XML（form.bpmnXml） -->
        <WorkflowDesigner
          v-model="form.nodes"
          v-model:bpmn-xml="form.bpmnXml"
        />
      </template>
      <el-form v-else :model="form" label-position="top"
        ><!-- 发起流程表单：选择已启用的流程定义、填写业务标题与申请说明 -->
        <template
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
      ><!-- 弹窗底部按钮：取消 / 确定提交 -->
      <template #footer
        ><el-button @click="dialog = false">取消</el-button
        ><el-button type="primary" @click="save">确定提交</el-button></template
      ></el-dialog
    ><!-- 审批处理弹窗：填写审批意见并提交通过/驳回 -->
    <el-dialog
      v-model="handleDialog"
      :title="handleForm.action === 'APPROVE' ? '审批通过' : '审批驳回'"
      width="520px"
      ><!-- 审批意见输入框 -->
      <el-input
        v-model="handleForm.comment"
        type="textarea"
        :rows="5"
        placeholder="请输入审批意见"
      /><!-- 弹窗底部按钮：取消 / 确认通过或驳回 -->
      <template #footer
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
