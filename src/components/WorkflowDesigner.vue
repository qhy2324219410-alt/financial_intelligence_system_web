<script setup lang="ts">
/**
 * WorkflowDesigner 工作流设计器组件（基于 bpmn-js 的 BPMN 2.0 流程设计器）
 * 主要功能：
 * 1. 在画布中渲染/编辑 BPMN 流程，扩展支持 Flowable 的审批人属性（assignee 等）
 * 2. 与父组件双向绑定：v-model 绑定审批节点数组，v-model:bpmnXml 绑定 BPMN XML 字符串
 * 3. 工具栏提供：新增审批节点、缩放、适应画布、导出 BPMN、重置
 * 4. 右侧属性面板展示并修改选中元素的名称、审批人、候选用户/角色、表单标识等
 */
// 导入 Vue 组合式 API：computed 计算属性、nextTick 等待 DOM 更新、onBeforeUnmount/onMounted 生命周期、ref 响应式引用、watch 侦听器
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
// 导入 bpmn-js 的 Modeler（可编辑的 BPMN 模型器）
import Modeler from "bpmn-js/lib/Modeler";
// 导入 Element Plus 图标组件：适应画布、删除、下载、新增、重置、缩小、放大
import {
  Aim,
  Delete,
  Download,
  Plus,
  Refresh,
  ZoomIn,
  ZoomOut,
} from "@element-plus/icons-vue";

// 流程节点数据结构：name 为节点名称，assignee 为审批人（Flowable 用户标识）
type FlowNode = { name: string; assignee: string };
// BPMN 画布元素数据结构：id 元素 ID、type 元素类型、businessObject 为 bpmn-js 内部业务对象（存放 name/assignee 等属性）
type BpmnElement = { id: string; type: string; businessObject: any };

// 组件入参：modelValue 为审批节点数组（支持 v-model），bpmnXml 为可选的 BPMN XML 字符串（支持 v-model:bpmnXml）
const props = defineProps<{ modelValue: FlowNode[]; bpmnXml?: string }>();
// 组件事件：update:modelValue 在节点列表变化时通知父组件；update:bpmnXml 在 XML 变化时通知父组件
const emit = defineEmits<{
  (event: "update:modelValue", value: FlowNode[]): void;
  (event: "update:bpmnXml", value: string): void;
}>();

// 画布容器的 DOM 引用，挂载后交给 bpmn-js Modeler 使用
const canvasRef = ref<HTMLElement>();
// 当前在画布中选中的 BPMN 元素（未选中时回退为流程根节点 bpmn:Process）
const selected = ref<BpmnElement>();
// 选中元素的 BPMN 类型（如 bpmn:UserTask），用于属性面板按类型条件渲染
const selectedType = computed(
  () => selected.value?.businessObject?.$type || ""
);
// 是否为用户任务（审批节点）
const isUserTask = computed(() => selectedType.value === "bpmn:UserTask");
// 是否为顺序连线
const isSequenceFlow = computed(
  () => selectedType.value === "bpmn:SequenceFlow"
);
// 是否为流程根元素
const isProcess = computed(() => selectedType.value === "bpmn:Process");
// 仅非流程根元素才允许删除
const canDelete = computed(() => !!selected.value && !isProcess.value);
// bpmn-js Modeler 实例（在 onMounted 中创建）
let modeler: any;
// 是否正在导入 XML，用于避免导入过程触发同步/侦听形成循环
let importing = false;
// 变更同步的防抖定时器句柄
let saveTimer: number | undefined;
// 最近一次由本组件向外发出的 XML，用于在 watch 中跳过自身引发的回流
let lastEmittedXml = "";

// Flowable 的 moddle 扩展描述：注册 flowable 命名空间，为用户任务补充 assignee/candidateUsers/candidateGroups/formKey 属性
const flowableDescriptor = {
  name: "Flowable",
  uri: "http://flowable.org/bpmn",
  prefix: "flowable",
  xml: { tagAlias: "lowerCase" },
  types: [
    {
      name: "UserTask",
      extends: ["bpmn:UserTask"],
      properties: [
        { name: "assignee", isAttr: true, type: "String" },
        { name: "candidateUsers", isAttr: true, type: "String" },
        { name: "candidateGroups", isAttr: true, type: "String" },
        { name: "formKey", isAttr: true, type: "String" },
      ],
    },
  ],
};

// bpmn-js 界面文案的中文词典：键为英文原文，值为对应的中文翻译
const dictionary: Record<string, string> = {
  "Activate the global connect tool": "连线工具",
  "Activate the hand tool": "移动画布",
  "Activate the lasso tool": "框选节点",
  "Activate the create/remove space tool": "调整空间",
  "Create StartEvent": "开始事件",
  "Create EndEvent": "结束事件",
  "Create Gateway": "网关",
  "Create Task": "任务节点",
  "Create expanded SubProcess": "子流程",
  "Create DataObjectReference": "数据对象",
  "Create DataStoreReference": "数据存储",
  "Create Group": "分组",
  "Activate hand tool": "移动画布",
  "Activate lasso tool": "框选节点",
  "Activate create/remove space tool": "调整空间",
  "Activate global connect tool": "连线工具",
  "Create start event": "开始事件",
  "Create intermediate/boundary event": "中间事件",
  "Create end event": "结束事件",
  "Create gateway": "网关",
  "Create task": "任务节点",
  "Create expanded sub-process": "子流程",
  "Create data object reference": "数据对象",
  "Create data store reference": "数据存储",
  "Create pool/participant": "流程池",
  "Create group": "分组",
  "Append end event": "追加结束事件",
  "Append gateway": "追加网关",
  "Append task": "追加任务",
  "Append intermediate/boundary event": "追加中间事件",
  "Add text annotation": "添加文本注释",
  "Change element": "更改节点类型",
  "Connect to other element": "连接到其他节点",
  Delete: "删除",
  "Append Task": "追加任务",
  "Append Gateway": "追加网关",
  "Append EndEvent": "追加结束事件",
  "Change type": "更改节点类型",
  "Connect using Sequence/MessageFlow or Association": "创建连线",
  Remove: "删除",
};
/**
 * 将 bpmn-js 的英文界面模板翻译为中文，并替换其中的占位符
 * @param template 英文原文（作为词典键）
 * @param replacements 占位符参数映射，如 { element: "任务1" }
 * @returns 翻译后的中文文案
 */
function translate(template: string, replacements: Record<string, string>) {
  const value = dictionary[template] || template;
  return value.replace(
    /{([^}]+)}/g,
    (_: string, key: string) => replacements?.[key] || `{${key}}`
  );
}
// 供 bpmn-js 使用的翻译模块：把 translate 函数注册到 "translate.value" 依赖上
const translateModule = { translate: ["value", translate] };

/**
 * 将任意字符串规整为合法的 XML/BPMN ID（仅保留字母、数字、下划线，且以字母或下划线开头）
 * @param value 原始字符串
 * @returns 安全可用的 ID
 */
function safeId(value: string) {
  const normalized = value.replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(normalized)
    ? normalized
    : `process_${normalized || Date.now()}`;
}
/**
 * 根据审批节点列表生成默认的 BPMN 2.0 流程定义 XML（字符串模板）
 * 结构为：开始事件 -> 若干 userTask（审批节点）-> 结束事件，并附带 BPMNDiagram 图形坐标信息
 * @param nodes 审批节点数组；为空时默认生成一个“部门负责人审批”节点
 * @returns 完整的 BPMN XML 字符串
 */
function initialXml(nodes: FlowNode[] = []) {
  // 未传入节点时使用默认审批节点
  const list = nodes.length
    ? nodes
    : [{ name: "部门负责人审批", assignee: "admin" }];
  // 生成流程 ID（仅保留合法字符）
  const processId = safeId(`process_${Date.now()}`);
  // 以下分别拼接：流程元素、顺序连线、节点图形（BPMNShape）、连线路径（BPMNEdge）
  let elements =
    '<bpmn:startEvent id="StartEvent_1" name="发起申请"><bpmn:outgoing>Flow_0</bpmn:outgoing></bpmn:startEvent>';
  let flows = "";
  let shapes =
    '<bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="170" y="220" width="36" height="36" /></bpmndi:BPMNShape>';
  let edges = "";
  // 记录当前连线起点（初始为开始事件）及其右边缘的 X 坐标
  let source = "StartEvent_1";
  let sourceX = 206;
  list.forEach((node, index) => {
    // 为每个节点计算唯一 ID、前置连线 ID 与横向排布的坐标
    const id = `UserTask_${index + 1}`;
    const flowId = `Flow_${index}`;
    const x = 280 + index * 220;
    // 对节点名称和审批人做 XML 转义，避免特殊字符破坏 XML 结构
    const escapedName = escapeXml(node.name || "审批节点");
    const escapedAssignee = escapeXml(node.assignee || "admin");
    // 拼接用户任务元素（含入/出连线引用及 flowable:assignee 属性）
    elements += `<bpmn:userTask id="${id}" name="${escapedName}" flowable:assignee="${escapedAssignee}"><bpmn:incoming>${flowId}</bpmn:incoming><bpmn:outgoing>Flow_${
      index + 1
    }</bpmn:outgoing></bpmn:userTask>`;
    // 拼接连接上一节点到当前节点的顺序连线
    flows += `<bpmn:sequenceFlow id="${flowId}" sourceRef="${source}" targetRef="${id}" />`;
    // 拼接当前节点在画布上的图形位置
    shapes += `<bpmndi:BPMNShape id="${id}_di" bpmnElement="${id}"><dc:Bounds x="${x}" y="188" width="120" height="100" /></bpmndi:BPMNShape>`;
    // 拼接当前连线的路径点（水平连接）
    edges += `<bpmndi:BPMNEdge id="${flowId}_di" bpmnElement="${flowId}"><di:waypoint x="${sourceX}" y="238" /><di:waypoint x="${x}" y="238" /></bpmndi:BPMNEdge>`;
    // 更新下一段连线的起点为当前节点右边缘
    source = id;
    sourceX = x + 120;
  });
  // 在最后一个节点后追加结束事件及其连线
  const endX = 300 + list.length * 220;
  const endFlow = `Flow_${list.length}`;
  elements += `<bpmn:endEvent id="EndEvent_1" name="流程结束"><bpmn:incoming>${endFlow}</bpmn:incoming></bpmn:endEvent>`;
  flows += `<bpmn:sequenceFlow id="${endFlow}" sourceRef="${source}" targetRef="EndEvent_1" />`;
  shapes += `<bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1"><dc:Bounds x="${endX}" y="220" width="36" height="36" /></bpmndi:BPMNShape>`;
  edges += `<bpmndi:BPMNEdge id="${endFlow}_di" bpmnElement="${endFlow}"><di:waypoint x="${sourceX}" y="238" /><di:waypoint x="${endX}" y="238" /></bpmndi:BPMNEdge>`;
  // 组装完整的 BPMN 定义文档：包含 process 流程体与 BPMNDiagram 图形信息
  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:flowable="http://flowable.org/bpmn" id="Definitions_1" targetNamespace="http://finsight.local/workflow">
  <bpmn:process id="${processId}" name="审批流程" isExecutable="true">${elements}${flows}</bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1"><bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="${processId}">${shapes}${edges}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`;
}
/**
 * 对字符串进行 XML 特殊字符转义，防止破坏 XML 结构
 * @param value 原始文本
 * @returns 转义后的文本
 */
function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");
}
/**
 * 将 BPMN XML 导入画布
 * 若传入的 XML 缺失图形信息（不含 BPMNDiagram）则根据当前节点列表用 initialXml 重新生成
 * 导入后自动适应视口，并把最新结果同步给父组件
 * @param xml 可选的 BPMN XML 字符串
 */
async function importDiagram(xml?: string) {
  if (!modeler) return;
  // 导入期间置位标记，避免 commandStack 变更触发同步
  importing = true;
  try {
    const source =
      xml && xml.includes("BPMNDiagram") ? xml : initialXml(props.modelValue);
    await modeler.importXML(source);
    // 将画布缩放为适应视口大小
    modeler.get("canvas").zoom("fit-viewport");
    await syncXml();
  } finally {
    importing = false;
  }
}
/**
 * 从画布导出最新 BPMN XML 与审批节点列表，并同步给父组件
 * 副作用：触发 update:bpmnXml 和 update:modelValue 两个 v-model 事件
 */
async function syncXml() {
  if (!modeler) return;
  // 导出带格式化的 XML
  const { xml } = await modeler.saveXML({ format: true });
  lastEmittedXml = xml || "";
  emit("update:bpmnXml", xml || "");
  // 从流程根元素中提取所有用户任务（审批节点），换算为 FlowNode 列表
  const definitions = modeler.getDefinitions();
  const process = definitions.rootElements?.find(
    (item: any) => item.$type === "bpmn:Process"
  );
  const nodes = (process?.flowElements || [])
    .filter((item: any) => item.$type === "bpmn:UserTask")
    .map((item: any) => ({
      name: item.name || "审批节点",
      assignee: item.assignee || "",
    }));
  emit("update:modelValue", nodes);
}
// 防抖调度同步：命令栈变化后延迟 120ms 执行 syncXml，避免频繁导出
function scheduleSync() {
  if (importing) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(syncXml, 120);
}
/**
 * 修改当前选中元素的属性（如 name、assignee、formKey 等）
 * @param key 属性名
 * @param value 属性值（为空时写入 undefined 以移除该属性）
 */
function updateProperty(key: string, value: string) {
  if (!selected.value) return;
  modeler
    .get("modeling")
    .updateProperties(selected.value, { [key]: value || undefined });
}
// 删除当前选中的元素（流程根元素不可删除）
function removeSelected() {
  if (!canDelete.value) return;
  modeler.get("modeling").removeElements([selected.value]);
  selected.value = undefined;
}
// 在画布可视区域中心新增一个用户任务（审批节点），默认名称“审批节点”、审批人 admin，并自动选中
function addUserTask() {
  const elementFactory = modeler.get("elementFactory");
  const modeling = modeler.get("modeling");
  const canvas = modeler.get("canvas");
  const root = canvas.getRootElement();
  // 获取当前视口范围，用于计算画布中心坐标
  const viewbox = canvas.viewbox();
  const shape = elementFactory.createShape({
    type: "bpmn:UserTask",
    width: 120,
    height: 100,
  });
  modeling.createShape(
    shape,
    { x: viewbox.x + viewbox.width / 2, y: viewbox.y + viewbox.height / 2 },
    root
  );
  modeling.updateProperties(shape, { name: "审批节点", assignee: "admin" });
  modeler.get("selection").select(shape);
}
/**
 * 相对缩放画布
 * @param delta 缩放增量（正数放大、负数缩小），缩放范围限制在 0.3 ~ 3 倍
 */
function zoom(delta: number) {
  const canvas = modeler.get("canvas");
  const current = canvas.zoom();
  canvas.zoom(Math.max(0.3, Math.min(3, current + delta)));
}
// 让画布自适应视口大小
function fit() {
  modeler.get("canvas").zoom("fit-viewport");
}
// 重置流程：使用默认节点重新生成 BPMN 并导入画布
async function reset() {
  await importDiagram(initialXml());
}
// 导出当前流程为 process.bpmn20.xml 文件（通过临时 a 标签触发浏览器下载）
async function downloadXml() {
  const { xml } = await modeler.saveXML({ format: true });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
  link.download = "process.bpmn20.xml";
  link.click();
  // 下载触发后释放对象 URL，避免内存泄漏
  URL.revokeObjectURL(link.href);
}

// 组件挂载后：等待 DOM 就绪 -> 创建 bpmn-js Modeler -> 绑定事件 -> 导入初始 XML
onMounted(async () => {
  await nextTick();
  modeler = new Modeler({
    container: canvasRef.value,
    keyboard: { bindTo: window },
    additionalModules: [translateModule],
    moddleExtensions: { flowable: flowableDescriptor },
  });
  // 监听选中变化：未选中任何元素时回退选中流程根元素，便于展示流程级属性
  modeler.on("selection.changed", (event: any) => {
    selected.value = event.newSelection?.[0];
    if (!selected.value) {
      const process = modeler
        .getDefinitions()
        ?.rootElements?.find((item: any) => item.$type === "bpmn:Process");
      selected.value = process
        ? { id: process.id, type: "bpmn:Process", businessObject: process }
        : undefined;
    }
  });
  // 监听命令栈变化（任何增删改操作），防抖后同步 XML 与节点列表
  modeler.on("commandStack.changed", scheduleSync);
  await importDiagram(props.bpmnXml);
});
// 侦听父组件传入的 bpmnXml：仅当外部值变化且不是本组件刚发出的值时，重新导入画布
watch(
  () => props.bpmnXml,
  async (value) => {
    if (!modeler || importing || (value || "") === lastEmittedXml) return;
    await importDiagram(value);
  },
  { flush: "post" }
);
// 组件卸载前：清除同步定时器并销毁 modeler 实例，释放资源
onBeforeUnmount(() => {
  window.clearTimeout(saveTimer);
  modeler?.destroy();
});
</script>

<template>
  <!-- 设计器整体容器：上方工具栏 + 下方（画布 + 右侧属性面板） -->
  <div class="bpmn-designer-shell">
    <!-- 顶部工具栏：标题与操作按钮（新增节点、缩放、适应画布、导出、重置） -->
    <div class="bpmn-toolbar">
      <div class="toolbar-title">
        <i></i><b>BPMN 流程设计器</b><span>Flowable BPMN 2.0</span>
      </div>
      <div class="toolbar-actions">
        <el-button :icon="Plus" @click="addUserTask">审批节点</el-button>
        <el-button :icon="ZoomOut" circle @click="zoom(-0.1)" />
        <el-button :icon="ZoomIn" circle @click="zoom(0.1)" />
        <el-button :icon="Aim" @click="fit">适应画布</el-button>
        <el-button :icon="Download" @click="downloadXml">导出 BPMN</el-button>
        <el-button :icon="Refresh" @click="reset">重置</el-button>
      </div>
    </div>
    <!-- 工作区：左侧为 bpmn-js 画布容器，右侧为属性配置面板 -->
    <div class="bpmn-workspace">
      <!-- bpmn-js 画布挂载点，canvasRef 在挂载时交给 Modeler -->
      <div ref="canvasRef" class="bpmn-canvas"></div>
      <!-- 右侧属性面板：展示当前选中元素的摘要与可编辑属性 -->
      <aside class="bpmn-properties">
        <!-- 面板标题与删除按钮（流程根元素不显示删除） -->
        <div class="properties-heading">
          <div><b>属性配置</b><span>配置当前选中的流程元素</span></div>
          <el-button
            v-if="canDelete"
            text
            type="danger"
            :icon="Delete"
            @click="removeSelected"
          />
        </div>
        <!-- 已选中元素时显示元素摘要与属性表单 -->
        <template v-if="selected">
          <!-- 元素摘要：按选中类型显示图标字样（审/线/流/节）、名称与 BPMN 类型 -->
          <div class="element-summary">
            <span class="element-icon">{{
              isUserTask
                ? "审"
                : isSequenceFlow
                ? "线"
                : isProcess
                ? "流"
                : "节"
            }}</span>
            <div>
              <b>{{ selected.businessObject.name || selected.id }}</b
              ><small>{{ selectedType }}</small>
            </div>
          </div>
          <!-- 属性表单：元素 ID、节点名称等通用属性 -->
          <el-form label-position="top" class="property-form">
            <el-form-item label="元素 ID"
              ><el-input :model-value="selected.businessObject.id" disabled
            /></el-form-item>
            <el-form-item v-if="!isSequenceFlow" label="节点名称"
              ><el-input
                :model-value="selected.businessObject.name"
                placeholder="请输入节点名称"
                @update:model-value="updateProperty('name', $event)"
            /></el-form-item>
            <!-- 用户任务（审批节点）专属配置：审批人、候选用户/角色、表单标识等 -->
            <template v-if="isUserTask">
              <div class="property-section">审批人设置</div>
              <el-form-item label="指定用户"
                ><el-input
                  :model-value="selected.businessObject.assignee"
                  placeholder="平台用户名，如 admin"
                  @update:model-value="updateProperty('assignee', $event)"
              /></el-form-item>
              <el-form-item label="候选用户"
                ><el-input
                  :model-value="selected.businessObject.candidateUsers"
                  placeholder="多个用户名用英文逗号分隔"
                  @update:model-value="
                    updateProperty('candidateUsers', $event)
                  "
              /></el-form-item>
              <el-form-item label="候选角色"
                ><el-input
                  :model-value="selected.businessObject.candidateGroups"
                  placeholder="多个角色编码用英文逗号分隔"
                  @update:model-value="
                    updateProperty('candidateGroups', $event)
                  "
              /></el-form-item>
              <!-- 表单与审批行为相关配置 -->
              <div class="property-section">表单与操作</div>
              <el-form-item label="表单标识"
                ><el-input
                  :model-value="selected.businessObject.formKey"
                  placeholder="可选，绑定业务表单"
                  @update:model-value="updateProperty('formKey', $event)"
              /></el-form-item>
              <el-checkbox checked>允许填写审批意见</el-checkbox>
              <el-checkbox>审批人为空时自动跳过</el-checkbox>
            </template>
            <!-- 顺序连线专属配置：连线名称、只读条件表达式及提示 -->
            <template v-else-if="isSequenceFlow">
              <el-form-item label="连线名称"
                ><el-input
                  :model-value="selected.businessObject.name"
                  placeholder="例如：同意 / 金额大于 1 万"
                  @update:model-value="updateProperty('name', $event)"
              /></el-form-item>
              <el-form-item label="条件表达式"
                ><el-input
                  :model-value="
                    selected.businessObject.conditionExpression?.body
                  "
                  placeholder="例如 ${approved == true}"
                  disabled
              /></el-form-item>
              <el-alert
                title="条件分支可通过网关连接多个节点进行编排。"
                type="info"
                :closable="false"
              />
            </template>
            <!-- 流程根元素：仅显示操作提示 -->
            <template v-else-if="isProcess">
              <el-alert
                title="从左侧工具栏拖入任务、网关、事件；选中节点可配置审批人。"
                type="success"
                :closable="false"
                show-icon
              />
            </template>
          </el-form>
        </template>
        <el-empty v-else description="请选择一个流程元素" :image-size="72" />
      </aside>
    </div>
  </div>
</template>
