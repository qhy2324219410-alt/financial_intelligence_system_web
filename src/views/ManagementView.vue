<script setup lang="ts">
/**
 * 系统管理页面（用户 / 角色 / 菜单 / 部门 / 知识库）
 * 根据路由 meta.kind 动态复用同一套界面：
 * - 列表展示：按 schemas 定义的列渲染数据，支持关键字前端过滤
 * - 新建 / 编辑：根据 kind 渲染不同表单字段，通过弹窗提交
 * - 删除、强制退出在线用户（仅用户模块）、角色菜单权限树勾选
 */
// Vue 响应式与生命周期 API
import { computed, nextTick, onMounted, reactive, ref } from "vue";
// 路由钩子：读取当前路由 meta 中的模块类型与标题
import { useRoute } from "vue-router";
// Element Plus 消息提示与确认框
import { ElMessage, ElMessageBox } from "element-plus";
// Element Plus 图标组件
import {
  Plus,
  Search,
  Refresh,
  Edit,
  Delete,
  Download,
  SwitchButton,
} from "@element-plus/icons-vue";
// 封装好的 HTTP 请求实例
import http from "../api";
// 路由信息：kind 为当前管理模块类型（users/roles/menus/departments/knowledge），title 为页面标题
const route = useRoute(),
  kind = route.meta.kind as string,
  title = route.meta.title as string,
  // 列表加载中标记
  loading = ref(false),
  // 当前模块的数据列表
  rows = ref<any[]>([]),
  // 搜索关键字，用于前端过滤列表
  keyword = ref(""),
  // 新建/编辑弹窗是否显示
  dialog = ref(false),
  // 当前正在编辑的记录，null 表示新建
  editing = ref<any>(null),
  // 角色编辑弹窗中的菜单权限树组件实例
  tree = ref(),
  // 新建/编辑表单数据
  form = reactive<any>({}),
  // 表单下拉/复选框数据源：角色、菜单、部门
  refs = reactive<any>({ roles: [], menus: [], departments: [] });
// 各模块对应的后端接口路径
const path: any = {
  users: "/system/users",
  roles: "/system/roles",
  menus: "/system/menus",
  departments: "/system/departments",
  knowledge: "/ai/knowledge",
};
// 各模块表格列定义：[字段名, 列标题]
const schemas: any = {
  users: [
    ["username", "用户名"],
    ["nickname", "姓名"],
    ["department_name", "部门"],
    ["role_names", "角色"],
    ["email", "邮箱"],
    ["online", "在线状态"],
    ["status", "状态"],
  ],
  roles: [
    ["name", "角色名称"],
    ["code", "角色编码"],
    ["description", "角色说明"],
    ["status", "状态"],
  ],
  menus: [
    ["name", "菜单名称"],
    ["type", "类型"],
    ["path", "路由地址"],
    ["permission", "权限标识"],
    ["sort_order", "排序"],
  ],
  departments: [
    ["name", "部门名称"],
    ["leader", "负责人"],
    ["phone", "联系电话"],
    ["sort_order", "排序"],
    ["status", "状态"],
  ],
  knowledge: [
    ["title", "文档标题"],
    ["content", "知识内容"],
    ["created_at", "创建时间"],
  ],
};
// 根据关键字对列表做前端过滤：将每行数据序列化后做忽略大小写的包含匹配
const filtered = computed(() =>
  rows.value.filter(
    (x) =>
      !keyword.value ||
      JSON.stringify(x).toLowerCase().includes(keyword.value.toLowerCase())
  )
);
// 各模块的页面说明文案
const subtitle: any = {
  users: "维护企业成员账号、组织归属与访问角色",
  roles: "配置角色信息与菜单数据权限",
  menus: "维护平台导航、功能入口与权限标识",
  departments: "管理企业组织架构与部门负责人",
  knowledge: "构建面向大模型的企业向量知识库",
};
// 将扁平的菜单列表构建成树形结构，供上级菜单选择等场景使用
const menuTree = computed(() => {
  // 为每个节点补充 children 数组，并按 id 建立索引
  const nodes = refs.menus.map((x: any) => ({ ...x, children: [] })),
    map = new Map(nodes.map((x: any) => [Number(x.id), x])),
    roots: any[] = [];
  // 根据 parent_id 挂接到父节点下，找不到父节点的作为根节点
  nodes.forEach((x: any) => {
    const p = x.parent_id == null ? null : map.get(Number(x.parent_id));
    p ? (p as any).children.push(x) : roots.push(x);
  });
  return roots;
});
/**
 * 加载当前模块的列表数据
 * 副作用：更新 loading 状态并写入 rows
 */
async function load() {
  // 开启加载动画
  loading.value = true;
  try {
    // 按模块对应的接口路径请求列表数据
    rows.value = (await http.get(path[kind])) as any[];
  } finally {
    // 无论请求成功与否都关闭加载动画
    loading.value = false;
  }
}
/**
 * 加载表单所需的数据源：角色、菜单、部门
 * 副作用：写入 refs；角色模块下会把菜单数据转换成树形供权限树使用
 */
async function loadRefs() {
  // 并行请求角色、菜单、部门三份数据
  const [r, m, d]: any = await Promise.all([
    http.get("/system/roles"),
    http.get("/system/menus"),
    http.get("/system/departments"),
  ]);
  // 角色、部门保持扁平列表；菜单在角色模块下需转为树形
  refs.roles = r;
  refs.menus = kind === "roles" ? toTree(m) : m;
  refs.departments = d;
}
/**
 * 将扁平的菜单数组转换为带 children 的树形结构
 * 参数：items 后端返回的菜单列表（含 parent_id 字段）
 * 返回：根节点数组
 */
function toTree(items: any[]) {
  // 拷贝节点并补充 children 字段，按 id 建立索引
  const nodes = items.map((x) => ({ ...x, children: [] })),
    map = new Map(nodes.map((x) => [Number(x.id), x])),
    roots: any[] = [];
  // 根据 parent_id 将节点挂到父节点下，找不到父节点的作为根节点
  nodes.forEach((x) => {
    const p = x.parent_id == null ? null : map.get(Number(x.parent_id));
    p ? (p as any).children.push(x) : roots.push(x);
  });
  return roots;
}
/**
 * 根据当前模块 kind 返回新建表单的默认值
 * 返回：各模块对应的初始表单对象
 */
function defaults() {
  // 用户模块：账号、密码、部门、角色等
  if (kind === "users")
    return {
      username: "",
      password: "",
      nickname: "",
      email: "",
      phone: "",
      departmentId: null,
      status: true,
      roleIds: [],
    };
  // 角色模块：角色基本信息与菜单权限 ID 列表
  if (kind === "roles")
    return { name: "", code: "", description: "", status: true, menuIds: [] };
  // 菜单模块：上级菜单、类型、路由地址、权限标识、图标、排序等
  if (kind === "menus")
    return {
      parentId: null,
      name: "",
      type: "MENU",
      path: "",
      permission: "",
      icon: "",
      sortOrder: 0,
      visible: true,
    };
  // 部门模块：上级部门、负责人、联系电话、排序等
  if (kind === "departments")
    return {
      parentId: null,
      name: "",
      leader: "",
      phone: "",
      sortOrder: 0,
      status: true,
    };
  // 知识库模块（默认分支）：文档标题与知识内容
  return { title: "", content: "" };
}
/**
 * 打开新建或编辑弹窗
 * 参数：row 传入时为编辑该记录，不传为新建
 * 副作用：重置并填充表单、打开弹窗；角色模块还会回显权限树并展开全部节点
 */
async function open(row?: any) {
  // 记录编辑对象（null 表示新建）
  editing.value = row || null;
  // 清空上次表单残留字段，再合并默认值与当前行数据
  Object.keys(form).forEach((k) => delete form[k]);
  Object.assign(form, defaults(), row || {});
  // 各模块前后端字段命名差异的映射处理
  if (kind === "users") {
    form.departmentId = row?.department_id;
    form.roleIds = [];
  }
  // 角色：回显已勾选的菜单权限 ID
  if (kind === "roles") form.menuIds = row?.menu_ids || [];
  // 菜单：回显上级菜单与排序号
  if (kind === "menus") {
    form.parentId = row?.parent_id;
    form.sortOrder = row?.sort_order;
  }
  // 部门：回显上级部门与排序号
  if (kind === "departments") {
    form.parentId = row?.parent_id;
    form.sortOrder = row?.sort_order;
  }
  // 打开弹窗
  dialog.value = true;
  // 角色模块需等弹窗内的树组件渲染完成后，再回显已选菜单并展开全部节点
  if (kind === "roles") {
    // 等待下一个 DOM 更新周期，确保 el-tree 已挂载
    await nextTick();
    // 设置勾选节点
    tree.value?.setCheckedKeys(form.menuIds || []);
    // 递归展开全部树节点
    expandNodes(tree.value?.store.root.childNodes || []);
  }
}
/**
 * 递归展开树组件的所有节点
 * 参数：nodes 树节点数组（Element Plus 内部节点）
 */
function expandNodes(nodes: any[]) {
  // 逐个展开当前节点，并递归处理其子节点
  nodes.forEach((n) => {
    n.expand();
    expandNodes(n.childNodes || []);
  });
}
/**
 * 保存表单：编辑时调用 PUT 更新，新建时调用 POST 创建
 * 副作用：提交成功后提示、关闭弹窗并刷新列表
 */
async function save() {
  // 角色模块：收集权限树中全选与半选的节点 ID 作为菜单权限
  if (kind === "roles" && tree.value)
    form.menuIds = [
      ...tree.value.getCheckedKeys(),
      ...tree.value.getHalfCheckedKeys(),
    ];
  // 根据是否存在编辑对象选择更新或新建接口
  if (editing.value) await http.put(`${path[kind]}/${editing.value.id}`, form);
  else await http.post(path[kind], form);
  // 保存成功后的提示、关闭弹窗并刷新列表
  ElMessage.success("保存成功");
  dialog.value = false;
  load();
}
/**
 * 删除指定记录
 * 参数：row 要删除的行数据
 * 副作用：弹出确认框，确认后调用删除接口并刷新列表
 */
async function remove(row: any) {
  // 二次确认，防止误删
  await ElMessageBox.confirm(
    `确定删除“${row.name || row.nickname || row.title}”吗？此操作不可撤销。`,
    "删除确认",
    { type: "warning" }
  );
  // 调用删除接口，成功后提示并刷新列表
  await http.delete(`${path[kind]}/${row.id}`);
  ElMessage.success("删除成功");
  load();
}
/**
 * 强制指定用户的所有在线会话退出登录
 * 参数：row 用户行数据
 * 副作用：确认后调用强制退出接口，提示终止的会话数并刷新列表
 */
async function forceLogout(row: any) {
  // 二次确认
  await ElMessageBox.confirm(
    `确定强制“${row.nickname || row.username}”的所有设备退出吗？`,
    "强制退出确认",
    { type: "warning" }
  );
  // 调用强制退出接口，返回被终止的会话数量
  const result: any = await http.post(`/system/users/${row.id}/force-logout`);
  ElMessage.success(
    result.sessions > 0
      ? `已终止 ${result.sessions} 个在线会话`
      : "该用户当前不在线"
  );
  load();
}
/**
 * 表格单元格格式化函数
 * 参数：v 原始值，key 字段名
 * 返回：状态/在线状态转为中文，时间字段格式化为本地时间，空值显示为“—”
 */
function display(v: any, key: string) {
  // 状态字段：布尔值转启用/停用
  if (key === "status") return v ? "启用" : "停用";
  // 在线状态字段：布尔值转在线/离线
  if (key === "online") return v ? "在线" : "离线";
  // 时间字段（如 created_at）：格式化为本地时间字符串
  if (key.endsWith("_at")) return new Date(v).toLocaleString();
  // 其他字段原样返回，空值以破折号占位
  return v ?? "—";
}
// 页面挂载后立即加载列表数据与表单引用数据
onMounted(() => {
  // 加载当前模块列表
  load();
  // 加载角色/菜单/部门等下拉选项
  loadRefs();
});
</script>
<template>
  <div>
    <!-- 数据列表卡片：包含搜索工具栏、表格与底部统计/分页 -->
    <el-card shadow="never" class="data-card"
      ><!-- 工具栏：关键字搜索、新建、导出、刷新 --><div class="table-toolbar">
        <el-input
          v-model="keyword"
          :prefix-icon="Search"
          clearable
          placeholder="输入名称、编码或关键字搜索"
          class="table-search"
        />
        <div>
          <el-button type="primary" :icon="Plus" @click="open()"
            >新建{{ title.replace("管理", "").replace("向量", "") }}</el-button
          ><el-button :icon="Download">导出</el-button
          ><el-button :icon="Refresh" @click="load">刷新</el-button>
        </div>
      </div>
      <!-- 数据表格：按 schemas 定义的列渲染，状态列以标签展示，右侧为行操作 -->
      <el-table v-loading="loading" :data="filtered" row-key="id" stripe
        ><el-table-column type="selection" width="48" /><el-table-column
          v-for="c in schemas[kind]"
          :key="c[0]"
          :prop="c[0]"
          :label="c[1]"
          min-width="130"
          show-overflow-tooltip
          ><template #default="{ row }"
            ><el-tag
              v-if="c[0] === 'status' || c[0] === 'online'"
              :type="row[c[0]] ? 'success' : 'info'"
              effect="light"
              round
              >{{ display(row[c[0]], c[0]) }}</el-tag
            ><span v-else>{{ display(row[c[0]], c[0]) }}</span></template
          ></el-table-column
        ><el-table-column
          label="操作"
          :width="kind === 'users' ? 245 : 150"
          fixed="right"
          ><template #default="{ row }"
            ><el-button
              v-if="kind === 'users'"
              link
              type="warning"
              :icon="SwitchButton"
              :disabled="!row.online"
              @click="forceLogout(row)"
              >强制退出</el-button
            ><el-button link type="primary" :icon="Edit" @click="open(row)"
              >编辑</el-button
            ><el-button link type="danger" :icon="Delete" @click="remove(row)"
              >删除</el-button
            ></template
          ></el-table-column
        ></el-table
      >
      <!-- 表格底部：显示条数与分页器 -->
      <div class="table-footer">
        <span>已显示 {{ filtered.length }} 条数据</span
        ><el-pagination
          background
          layout="prev,pager,next"
          :total="filtered.length"
          :page-size="10"
        /></div></el-card
    ><!-- 新建/编辑弹窗：根据模块类型渲染不同表单字段 -->
    <el-dialog
      v-model="dialog"
      :title="`${editing ? '编辑' : '新建'}${title}`"
      width="680px"
      destroy-on-close
      ><el-form :model="form" label-position="top" class="entity-form"
        ><!-- 用户表单：账号、姓名、密码、所属部门、联系方式与角色分配 --><template v-if="kind === 'users'"
          ><el-form-item label="用户名" required
            ><el-input v-model="form.username" /></el-form-item
          ><el-form-item label="姓名" required
            ><el-input v-model="form.nickname" /></el-form-item
          ><el-form-item label="登录密码"
            ><el-input
              v-model="form.password"
              type="password"
              show-password
              placeholder="编辑时留空则不修改" /></el-form-item
          ><el-form-item label="所属部门"
            ><el-select v-model="form.departmentId"
              ><el-option
                v-for="d in refs.departments"
                :label="d.name"
                :value="d.id" /></el-select></el-form-item
          ><el-form-item label="邮箱"
            ><el-input v-model="form.email" /></el-form-item
          ><el-form-item label="手机号"
            ><el-input v-model="form.phone" /></el-form-item
          ><el-form-item label="分配角色" class="full"
            ><el-checkbox-group v-model="form.roleIds"
              ><el-checkbox
                v-for="r in refs.roles"
                :value="r.id"
                :label="r.name" /></el-checkbox-group></el-form-item></template
        ><template v-else-if="kind === 'roles'"
          ><el-form-item label="角色名称" required
            ><el-input v-model="form.name" /></el-form-item
          ><el-form-item label="角色编码" required
            ><el-input v-model="form.code" /></el-form-item
          ><el-form-item label="角色说明" class="full"
            ><el-input
              v-model="form.description"
              type="textarea" /></el-form-item
          ><el-form-item label="菜单权限" class="full"
            ><el-tree
              ref="tree"
              :data="refs.menus"
              node-key="id"
              show-checkbox
              :props="{ label: 'name' }" /></el-form-item></template
        ><template v-else-if="kind === 'menus'"
          ><el-form-item label="菜单名称" required
            ><el-input v-model="form.name" /></el-form-item
          ><el-form-item label="上级菜单"
            ><el-select v-model="form.parentId" clearable
              ><el-option
                v-for="m in refs.menus"
                :label="m.name"
                :value="m.id" /></el-select></el-form-item
          ><el-form-item label="菜单类型"
            ><el-radio-group v-model="form.type"
              ><el-radio-button
                label="目录"
                value="DIRECTORY" /><el-radio-button
                label="菜单"
                value="MENU" /><el-radio-button
                label="按钮"
                value="BUTTON" /></el-radio-group></el-form-item
          ><el-form-item label="显示排序"
            ><el-input-number v-model="form.sortOrder" /></el-form-item
          ><el-form-item label="路由地址"
            ><el-input v-model="form.path" /></el-form-item
          ><el-form-item label="权限标识"
            ><el-input v-model="form.permission" /></el-form-item></template
        ><template v-else-if="kind === 'departments'"
          ><el-form-item label="部门名称" required
            ><el-input v-model="form.name" /></el-form-item
          ><el-form-item label="上级部门"
            ><el-select v-model="form.parentId" clearable
              ><el-option
                v-for="d in refs.departments"
                :label="d.name"
                :value="d.id" /></el-select></el-form-item
          ><el-form-item label="负责人"
            ><el-input v-model="form.leader" /></el-form-item
          ><el-form-item label="联系电话"
            ><el-input v-model="form.phone" /></el-form-item
          ><el-form-item label="显示排序"
            ><el-input-number
              v-model="form.sortOrder" /></el-form-item></template
        ><template v-else
          ><el-form-item label="文档标题" class="full" required
            ><el-input v-model="form.title" /></el-form-item
          ><el-form-item label="知识内容" class="full" required
            ><el-input
              v-model="form.content"
              type="textarea"
              :rows="9"
              placeholder="保存后将自动生成向量并写入 pgvector" /></el-form-item></template
        ><el-form-item v-if="kind !== 'knowledge'" label="状态" class="full"
          ><el-switch
            v-model="form.status"
            active-text="启用"
            inactive-text="停用" /></el-form-item></el-form
      ><!-- 弹窗底部按钮：取消 / 保存配置 --><template #footer
        ><el-button @click="dialog = false">取消</el-button
        ><el-button type="primary" @click="save">保存配置</el-button></template
      ></el-dialog
    >
  </div>
</template>
