<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Modeler from "bpmn-js/lib/Modeler";
import { Aim, Delete, Download, Plus, Refresh, ZoomIn, ZoomOut } from "@element-plus/icons-vue";

type FlowNode = { name: string; assignee: string };
type BpmnElement = { id: string; type: string; businessObject: any };

const props = defineProps<{ modelValue: FlowNode[]; bpmnXml?: string }>();
const emit = defineEmits<{
  (event: "update:modelValue", value: FlowNode[]): void;
  (event: "update:bpmnXml", value: string): void;
}>();

const canvasRef = ref<HTMLElement>();
const selected = ref<BpmnElement>();
const selectedType = computed(() => selected.value?.businessObject?.$type || "");
const isUserTask = computed(() => selectedType.value === "bpmn:UserTask");
const isSequenceFlow = computed(() => selectedType.value === "bpmn:SequenceFlow");
const isProcess = computed(() => selectedType.value === "bpmn:Process");
const canDelete = computed(() => !!selected.value && !isProcess.value);
let modeler: any;
let importing = false;
let saveTimer: number | undefined;
let lastEmittedXml = "";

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
  "Remove": "删除",
};
function translate(template: string, replacements: Record<string, string>) {
  const value = dictionary[template] || template;
  return value.replace(/{([^}]+)}/g, (_: string, key: string) => replacements?.[key] || `{${key}}`);
}
const translateModule = { translate: ["value", translate] };

function safeId(value: string) {
  const normalized = value.replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(normalized) ? normalized : `process_${normalized || Date.now()}`;
}
function initialXml(nodes: FlowNode[] = []) {
  const list = nodes.length ? nodes : [{ name: "部门负责人审批", assignee: "admin" }];
  const processId = safeId(`process_${Date.now()}`);
  let elements = '<bpmn:startEvent id="StartEvent_1" name="发起申请"><bpmn:outgoing>Flow_0</bpmn:outgoing></bpmn:startEvent>';
  let flows = "";
  let shapes = '<bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="170" y="220" width="36" height="36" /></bpmndi:BPMNShape>';
  let edges = "";
  let source = "StartEvent_1";
  let sourceX = 206;
  list.forEach((node, index) => {
    const id = `UserTask_${index + 1}`;
    const flowId = `Flow_${index}`;
    const x = 280 + index * 220;
    const escapedName = escapeXml(node.name || "审批节点");
    const escapedAssignee = escapeXml(node.assignee || "admin");
    elements += `<bpmn:userTask id="${id}" name="${escapedName}" flowable:assignee="${escapedAssignee}"><bpmn:incoming>${flowId}</bpmn:incoming><bpmn:outgoing>Flow_${index + 1}</bpmn:outgoing></bpmn:userTask>`;
    flows += `<bpmn:sequenceFlow id="${flowId}" sourceRef="${source}" targetRef="${id}" />`;
    shapes += `<bpmndi:BPMNShape id="${id}_di" bpmnElement="${id}"><dc:Bounds x="${x}" y="188" width="120" height="100" /></bpmndi:BPMNShape>`;
    edges += `<bpmndi:BPMNEdge id="${flowId}_di" bpmnElement="${flowId}"><di:waypoint x="${sourceX}" y="238" /><di:waypoint x="${x}" y="238" /></bpmndi:BPMNEdge>`;
    source = id;
    sourceX = x + 120;
  });
  const endX = 300 + list.length * 220;
  const endFlow = `Flow_${list.length}`;
  elements += `<bpmn:endEvent id="EndEvent_1" name="流程结束"><bpmn:incoming>${endFlow}</bpmn:incoming></bpmn:endEvent>`;
  flows += `<bpmn:sequenceFlow id="${endFlow}" sourceRef="${source}" targetRef="EndEvent_1" />`;
  shapes += `<bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1"><dc:Bounds x="${endX}" y="220" width="36" height="36" /></bpmndi:BPMNShape>`;
  edges += `<bpmndi:BPMNEdge id="${endFlow}_di" bpmnElement="${endFlow}"><di:waypoint x="${sourceX}" y="238" /><di:waypoint x="${endX}" y="238" /></bpmndi:BPMNEdge>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:flowable="http://flowable.org/bpmn" id="Definitions_1" targetNamespace="http://finsight.local/workflow">
  <bpmn:process id="${processId}" name="审批流程" isExecutable="true">${elements}${flows}</bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1"><bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="${processId}">${shapes}${edges}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`;
}
function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}
async function importDiagram(xml?: string) {
  if (!modeler) return;
  importing = true;
  try {
    const source = xml && xml.includes("BPMNDiagram") ? xml : initialXml(props.modelValue);
    await modeler.importXML(source);
    modeler.get("canvas").zoom("fit-viewport");
    await syncXml();
  } finally {
    importing = false;
  }
}
async function syncXml() {
  if (!modeler) return;
  const { xml } = await modeler.saveXML({ format: true });
  lastEmittedXml = xml || "";
  emit("update:bpmnXml", xml || "");
  const definitions = modeler.getDefinitions();
  const process = definitions.rootElements?.find((item: any) => item.$type === "bpmn:Process");
  const nodes = (process?.flowElements || [])
    .filter((item: any) => item.$type === "bpmn:UserTask")
    .map((item: any) => ({ name: item.name || "审批节点", assignee: item.assignee || "" }));
  emit("update:modelValue", nodes);
}
function scheduleSync() {
  if (importing) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(syncXml, 120);
}
function updateProperty(key: string, value: string) {
  if (!selected.value) return;
  modeler.get("modeling").updateProperties(selected.value, { [key]: value || undefined });
}
function removeSelected() {
  if (!canDelete.value) return;
  modeler.get("modeling").removeElements([selected.value]);
  selected.value = undefined;
}
function addUserTask() {
  const elementFactory = modeler.get("elementFactory");
  const modeling = modeler.get("modeling");
  const canvas = modeler.get("canvas");
  const root = canvas.getRootElement();
  const viewbox = canvas.viewbox();
  const shape = elementFactory.createShape({ type: "bpmn:UserTask", width: 120, height: 100 });
  modeling.createShape(shape, { x: viewbox.x + viewbox.width / 2, y: viewbox.y + viewbox.height / 2 }, root);
  modeling.updateProperties(shape, { name: "审批节点", assignee: "admin" });
  modeler.get("selection").select(shape);
}
function zoom(delta: number) {
  const canvas = modeler.get("canvas");
  const current = canvas.zoom();
  canvas.zoom(Math.max(0.3, Math.min(3, current + delta)));
}
function fit() {
  modeler.get("canvas").zoom("fit-viewport");
}
async function reset() {
  await importDiagram(initialXml());
}
async function downloadXml() {
  const { xml } = await modeler.saveXML({ format: true });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
  link.download = "process.bpmn20.xml";
  link.click();
  URL.revokeObjectURL(link.href);
}

onMounted(async () => {
  await nextTick();
  modeler = new Modeler({
    container: canvasRef.value,
    keyboard: { bindTo: window },
    additionalModules: [translateModule],
    moddleExtensions: { flowable: flowableDescriptor },
  });
  modeler.on("selection.changed", (event: any) => {
    selected.value = event.newSelection?.[0];
    if (!selected.value) {
      const process = modeler.getDefinitions()?.rootElements?.find((item: any) => item.$type === "bpmn:Process");
      selected.value = process ? { id: process.id, type: "bpmn:Process", businessObject: process } : undefined;
    }
  });
  modeler.on("commandStack.changed", scheduleSync);
  await importDiagram(props.bpmnXml);
});
watch(() => props.bpmnXml, async (value) => {
  if (!modeler || importing || (value || "") === lastEmittedXml) return;
  await importDiagram(value);
}, { flush: "post" });
onBeforeUnmount(() => {
  window.clearTimeout(saveTimer);
  modeler?.destroy();
});
</script>

<template>
  <div class="bpmn-designer-shell">
    <div class="bpmn-toolbar">
      <div class="toolbar-title"><i></i><b>BPMN 流程设计器</b><span>Flowable BPMN 2.0</span></div>
      <div class="toolbar-actions">
        <el-button :icon="Plus" @click="addUserTask">审批节点</el-button>
        <el-button :icon="ZoomOut" circle @click="zoom(-0.1)" />
        <el-button :icon="ZoomIn" circle @click="zoom(0.1)" />
        <el-button :icon="Aim" @click="fit">适应画布</el-button>
        <el-button :icon="Download" @click="downloadXml">导出 BPMN</el-button>
        <el-button :icon="Refresh" @click="reset">重置</el-button>
      </div>
    </div>
    <div class="bpmn-workspace">
      <div ref="canvasRef" class="bpmn-canvas"></div>
      <aside class="bpmn-properties">
        <div class="properties-heading">
          <div><b>属性配置</b><span>配置当前选中的流程元素</span></div>
          <el-button v-if="canDelete" text type="danger" :icon="Delete" @click="removeSelected" />
        </div>
        <template v-if="selected">
          <div class="element-summary">
            <span class="element-icon">{{ isUserTask ? "审" : isSequenceFlow ? "线" : isProcess ? "流" : "节" }}</span>
            <div><b>{{ selected.businessObject.name || selected.id }}</b><small>{{ selectedType }}</small></div>
          </div>
          <el-form label-position="top" class="property-form">
            <el-form-item label="元素 ID"><el-input :model-value="selected.businessObject.id" disabled /></el-form-item>
            <el-form-item v-if="!isSequenceFlow" label="节点名称"><el-input :model-value="selected.businessObject.name" placeholder="请输入节点名称" @update:model-value="updateProperty('name', $event)" /></el-form-item>
            <template v-if="isUserTask">
              <div class="property-section">审批人设置</div>
              <el-form-item label="指定用户"><el-input :model-value="selected.businessObject.assignee" placeholder="平台用户名，如 admin" @update:model-value="updateProperty('assignee', $event)" /></el-form-item>
              <el-form-item label="候选用户"><el-input :model-value="selected.businessObject.candidateUsers" placeholder="多个用户名用英文逗号分隔" @update:model-value="updateProperty('candidateUsers', $event)" /></el-form-item>
              <el-form-item label="候选角色"><el-input :model-value="selected.businessObject.candidateGroups" placeholder="多个角色编码用英文逗号分隔" @update:model-value="updateProperty('candidateGroups', $event)" /></el-form-item>
              <div class="property-section">表单与操作</div>
              <el-form-item label="表单标识"><el-input :model-value="selected.businessObject.formKey" placeholder="可选，绑定业务表单" @update:model-value="updateProperty('formKey', $event)" /></el-form-item>
              <el-checkbox checked>允许填写审批意见</el-checkbox>
              <el-checkbox>审批人为空时自动跳过</el-checkbox>
            </template>
            <template v-else-if="isSequenceFlow">
              <el-form-item label="连线名称"><el-input :model-value="selected.businessObject.name" placeholder="例如：同意 / 金额大于 1 万" @update:model-value="updateProperty('name', $event)" /></el-form-item>
              <el-form-item label="条件表达式"><el-input :model-value="selected.businessObject.conditionExpression?.body" placeholder="例如 ${approved == true}" disabled /></el-form-item>
              <el-alert title="条件分支可通过网关连接多个节点进行编排。" type="info" :closable="false" />
            </template>
            <template v-else-if="isProcess">
              <el-alert title="从左侧工具栏拖入任务、网关、事件；选中节点可配置审批人。" type="success" :closable="false" show-icon />
            </template>
          </el-form>
        </template>
        <el-empty v-else description="请选择一个流程元素" :image-size="72" />
      </aside>
    </div>
  </div>
</template>
