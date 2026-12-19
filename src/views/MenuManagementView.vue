<script setup lang="ts">
/**
 * 菜单管理页面
 * 以树形表格展示平台导航的目录、菜单、按钮权限及多级层级结构：
 * - 支持新增根菜单 / 新增下级菜单、编辑、删除（级联删除下级）
 * - 支持展开/折叠全部节点与刷新列表
 * - 通过弹窗表单维护上级菜单、菜单类型、路由地址、图标、权限标识、排序与显示状态
 */
// Vue 响应式与生命周期 API
import { computed, onMounted, reactive, ref } from "vue";
// Element Plus 消息提示与确认框
import { ElMessage, ElMessageBox } from "element-plus";
// Element Plus 图标组件
import {
  Plus,
  Search,
  Refresh,
  Edit,
  Delete,
  FolderAdd,
  ArrowDownBold,
  ArrowUpBold,
} from "@element-plus/icons-vue";
// 封装好的 HTTP 请求实例
import http from "../api";
// 加载中标记 / 原始扁平菜单列表 / 搜索关键字 / 弹窗状态 / 编辑对象 / 是否展开全部 / 表单数据
const loading = ref(false),
  // 后端返回的菜单扁平列表
  rows = ref<any[]>([]),
  // 搜索关键字（绑定搜索框，当前未参与树数据过滤）
  keyword = ref(""),
  // 新增/编辑弹窗是否显示
  dialog = ref(false),
  // 当前编辑的菜单行，为空表示新增
  editing = ref<any>(),
  // 树形表格是否默认展开全部节点
  expanded = ref(true),
  // 新增/编辑表单数据
  form = reactive<any>({});
/**
 * 将扁平菜单列表构建为树形结构，并按 sort_order 升序对每一层节点排序
 * 参数：items 后端返回的菜单列表
 * 返回：根节点数组
 */
function treeOf(items: any[]) {
  // 拷贝节点并补充 children 字段，按 id 建立索引
  const nodes = items.map((x) => ({ ...x, children: [] })),
    map = new Map(nodes.map((x) => [Number(x.id), x])),
    roots: any[] = [];
  // 根据 parent_id 将节点挂到父节点下，找不到父节点的作为根节点
  nodes.forEach((x) => {
    const p = x.parent_id == null ? null : map.get(Number(x.parent_id));
    p ? (p as any).children.push(x) : roots.push(x);
  });
  // 递归按排序号对每一层节点排序
  const sort = (a: any[]) => {
    a.sort((x, y) => (x.sort_order || 0) - (y.sort_order || 0));
    a.forEach((x) => sort(x.children));
  };
  sort(roots);
  return roots;
}
// 树形表格使用的数据
const tree = computed(() => treeOf(rows.value)),
  // 上级菜单下拉树使用的数据（与表格树一致）
  options = computed(() => tree.value);
/**
 * 加载全部菜单数据
 * 副作用：更新 loading 状态与 rows 列表
 */
async function load() {
  // 开启加载状态
  loading.value = true;
  try {
    // 请求菜单列表接口
    rows.value = (await http.get("/system/menus")) as any[];
  } finally {
    // 请求结束后关闭加载状态
    loading.value = false;
  }
}
/**
 * 生成新建菜单表单的默认值
 * 参数：parentId 上级菜单 ID，默认 null 表示根菜单
 * 返回：表单初始对象
 */
function defaults(parentId: any = null) {
  return {
    parentId,
    name: "",
    type: "MENU",
    path: "",
    icon: "",
    permission: "",
    sortOrder: 0,
    visible: true,
  };
}
/**
 * 打开新增或编辑菜单弹窗
 * 参数：row 传入时为编辑该菜单，parentId 用于新增下级菜单时指定上级
 * 副作用：重置并填充表单，打开弹窗
 */
function open(row?: any, parentId?: number) {
  // 记录编辑对象（null 表示新增）
  editing.value = row || null;
  // 清空表单旧字段，并合并默认值与当前行数据
  Object.keys(form).forEach((k) => delete form[k]);
  Object.assign(form, defaults(parentId ?? null), row || {});
  // 编辑时将后端的 parent_id / sort_order 映射为表单字段名
  if (row) {
    form.parentId = row.parent_id;
    form.sortOrder = row.sort_order;
  }
  // 打开弹窗
  dialog.value = true;
}
/**
 * 校验并保存菜单：有编辑对象则更新，否则新建
 * 副作用：保存成功后提示、关闭弹窗并刷新列表
 */
async function save() {
  // 菜单名称必填校验
  if (!form.name.trim()) return ElMessage.warning("请输入菜单名称");
  // 根据是否为编辑状态选择 PUT 更新或 POST 新建
  editing.value
    ? await http.put(`/system/menus/${editing.value.id}`, form)
    : await http.post("/system/menus", form);
  // 保存成功后的提示、关闭弹窗与刷新列表
  ElMessage.success("菜单保存成功");
  dialog.value = false;
  load();
}
/**
 * 删除指定菜单（会同时删除其全部下级菜单）
 * 副作用：弹出确认框，确认后调用删除接口并刷新列表
 */
async function remove(row: any) {
  // 删除前二次确认，提示会级联删除下级菜单
  await ElMessageBox.confirm(
    `删除“${row.name}”将同时删除其全部下级菜单，是否继续？`,
    "删除菜单",
    { type: "warning" }
  );
  // 调用删除接口并在成功后刷新列表
  await http.delete(`/system/menus/${row.id}`);
  ElMessage.success("删除成功");
  load();
}
/**
 * 将菜单类型编码转换为中文显示名称
 * 参数：t 菜单类型（DIRECTORY 目录 / MENU 菜单 / BUTTON 按钮）
 * 返回：中文名称
 */
function typeName(t: string) {
  return t === "DIRECTORY" ? "目录" : t === "BUTTON" ? "按钮" : "菜单";
}
/**
 * 获取菜单类型对应的 el-tag 颜色类型
 * 参数：t 菜单类型
 * 返回：Element Plus Tag 的 type 值
 */
function typeColor(t: string) {
  return t === "DIRECTORY" ? "warning" : t === "BUTTON" ? "info" : "primary";
}
// 页面挂载后加载菜单列表
onMounted(load);
</script>
<template>
  <div class="menu-page">
    <!-- 页面标题区：标题说明与新增根菜单按钮 -->
    <div class="page-heading">
      <div>
        <h1>菜单管理</h1>
        <p>维护目录、菜单、按钮权限以及多级导航结构</p>
      </div>
      <el-button type="primary" :icon="Plus" @click="open()"
        >新增根菜单</el-button
      >
    </div>
    <!-- 搜索区：按菜单名称输入关键字 -->
    <el-card shadow="never" class="menu-search"
      ><el-form inline
        ><el-form-item label="菜单名称"
          ><el-input
            v-model="keyword"
            clearable
            placeholder="请输入菜单名称"
            :prefix-icon="Search" /></el-form-item
        ><el-form-item
          ><el-button type="primary" :icon="Search">查询</el-button
          ><el-button :icon="Refresh" @click="keyword = ''"
            >重置</el-button
          ></el-form-item
        ></el-form
      ></el-card
    ><!-- 菜单列表卡片：工具栏与树形表格 -->
    <el-card shadow="never" class="data-card menu-table"
      ><!-- 工具栏：新增菜单、展开/折叠全部、刷新 --><div class="table-toolbar">
        <div>
          <el-button type="primary" :icon="Plus" @click="open()">新增</el-button
          ><el-button
            :icon="expanded ? ArrowUpBold : ArrowDownBold"
            @click="expanded = !expanded"
            >{{ expanded ? "折叠全部" : "展开全部" }}</el-button
          >
        </div>
        <el-button circle :icon="Refresh" @click="load" />
      </div>
      <!-- 树形表格：按层级展示菜单，支持快捷新增下级、编辑、删除 -->
      <el-table
        v-loading="loading"
        :data="tree"
        row-key="id"
        :default-expand-all="expanded"
        :key="String(expanded)"
        border
        ><el-table-column prop="name" label="菜单名称" min-width="210"
          ><template #default="{ row }"
            ><span class="menu-name">{{ row.name }}</span></template
          ></el-table-column
        ><el-table-column prop="type" label="类型" width="90" align="center"
          ><template #default="{ row }"
            ><el-tag :type="typeColor(row.type) as any" effect="light">{{
              typeName(row.type)
            }}</el-tag></template
          ></el-table-column
        ><el-table-column
          prop="icon"
          label="图标"
          width="110"
        /><el-table-column
          prop="path"
          label="路由地址"
          min-width="160"
        /><el-table-column
          prop="permission"
          label="权限标识"
          min-width="180"
        /><el-table-column
          prop="sort_order"
          label="排序"
          width="75"
          align="center"
        /><el-table-column prop="visible" label="显示" width="85" align="center"
          ><template #default="{ row }"
            ><el-switch
              v-model="row.visible"
              disabled /></template></el-table-column
        ><el-table-column label="操作" width="230" fixed="right"
          ><template #default="{ row }"
            ><el-button
              link
              type="primary"
              :icon="FolderAdd"
              @click="open(undefined, row.id)"
              >新增下级</el-button
            ><el-button link type="primary" :icon="Edit" @click="open(row)"
              >编辑</el-button
            ><el-button link type="danger" :icon="Delete" @click="remove(row)"
              >删除</el-button
            ></template
          ></el-table-column
        ></el-table
      ></el-card
    ><!-- 新增/编辑菜单弹窗 -->
    <el-dialog
      v-model="dialog"
      :title="editing ? '编辑菜单' : '新增菜单'"
      width="720px"
      ><!-- 菜单表单：上级菜单、类型、名称、排序、路由、图标、权限标识、显示状态 --><el-form :model="form" label-position="top" class="entity-form"
        ><el-form-item label="上级菜单" class="full"
          ><el-tree-select
            v-model="form.parentId"
            :data="options"
            node-key="id"
            :props="{ label: 'name', children: 'children' }"
            check-strictly
            clearable
            placeholder="不选择则创建根菜单"
            style="width: 100%" /></el-form-item
        ><el-form-item label="菜单类型" class="full"
          ><el-radio-group v-model="form.type"
            ><el-radio-button value="DIRECTORY">目录</el-radio-button
            ><el-radio-button value="MENU">菜单</el-radio-button
            ><el-radio-button value="BUTTON"
              >按钮/权限</el-radio-button
            ></el-radio-group
          ></el-form-item
        ><el-form-item label="菜单名称" required
          ><el-input v-model="form.name" /></el-form-item
        ><el-form-item label="显示排序"
          ><el-input-number
            v-model="form.sortOrder"
            :min="0"
            style="width: 100%" /></el-form-item
        ><el-form-item v-if="form.type !== 'BUTTON'" label="路由地址"
          ><el-input
            v-model="form.path"
            placeholder="例如 /system/users" /></el-form-item
        ><el-form-item label="图标"
          ><el-input v-model="form.icon" /></el-form-item
        ><el-form-item label="权限标识"
          ><el-input
            v-model="form.permission"
            placeholder="例如 system:user:list" /></el-form-item
        ><el-form-item v-if="form.type !== 'BUTTON'" label="显示状态"
          ><el-switch
            v-model="form.visible"
            active-text="显示"
            inactive-text="隐藏" /></el-form-item
        ><el-alert
          v-if="form.type === 'BUTTON'"
          class="full"
          title="按钮类型不会显示在左侧导航，仅用于角色按钮级权限控制。"
          type="info"
          :closable="false" /></el-form
      ><!-- 弹窗底部按钮：取消 / 确定保存 --><template #footer
        ><el-button @click="dialog = false">取消</el-button
        ><el-button type="primary" @click="save">确定保存</el-button></template
      ></el-dialog
    >
  </div>
</template>
