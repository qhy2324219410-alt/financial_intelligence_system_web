<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from "vue";
import { useRoute } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  Plus,
  Search,
  Refresh,
  Edit,
  Delete,
  Download,
  SwitchButton,
} from "@element-plus/icons-vue";
import http from "../api";
const route = useRoute(),
  kind = route.meta.kind as string,
  title = route.meta.title as string,
  loading = ref(false),
  rows = ref<any[]>([]),
  keyword = ref(""),
  dialog = ref(false),
  editing = ref<any>(null),
  tree = ref(),
  form = reactive<any>({}),
  refs = reactive<any>({ roles: [], menus: [], departments: [] });
const path: any = {
  users: "/system/users",
  roles: "/system/roles",
  menus: "/system/menus",
  departments: "/system/departments",
  knowledge: "/ai/knowledge",
};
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
const filtered = computed(() =>
  rows.value.filter(
    (x) =>
      !keyword.value ||
      JSON.stringify(x).toLowerCase().includes(keyword.value.toLowerCase()),
  ),
);
const subtitle: any = {
  users: "维护企业成员账号、组织归属与访问角色",
  roles: "配置角色信息与菜单数据权限",
  menus: "维护平台导航、功能入口与权限标识",
  departments: "管理企业组织架构与部门负责人",
  knowledge: "构建面向大模型的企业向量知识库",
};
const menuTree = computed(() => {
  const nodes = refs.menus.map((x: any) => ({ ...x, children: [] })),
    map = new Map(nodes.map((x: any) => [Number(x.id), x])),
    roots: any[] = [];
  nodes.forEach((x: any) => {
    const p = x.parent_id == null ? null : map.get(Number(x.parent_id));
    p ? (p as any).children.push(x) : roots.push(x);
  });
  return roots;
});
async function load() {
  loading.value = true;
  try {
    rows.value = (await http.get(path[kind])) as any[];
  } finally {
    loading.value = false;
  }
}
async function loadRefs() {
  const [r, m, d]: any = await Promise.all([
    http.get("/system/roles"),
    http.get("/system/menus"),
    http.get("/system/departments"),
  ]);
  refs.roles = r;
  refs.menus = kind === "roles" ? toTree(m) : m;
  refs.departments = d;
}
function toTree(items: any[]) {
  const nodes = items.map((x) => ({ ...x, children: [] })),
    map = new Map(nodes.map((x) => [Number(x.id), x])),
    roots: any[] = [];
  nodes.forEach((x) => {
    const p = x.parent_id == null ? null : map.get(Number(x.parent_id));
    p ? (p as any).children.push(x) : roots.push(x);
  });
  return roots;
}
function defaults() {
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
  if (kind === "roles")
    return { name: "", code: "", description: "", status: true, menuIds: [] };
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
  if (kind === "departments")
    return {
      parentId: null,
      name: "",
      leader: "",
      phone: "",
      sortOrder: 0,
      status: true,
    };
  return { title: "", content: "" };
}
async function open(row?: any) {
  editing.value = row || null;
  Object.keys(form).forEach((k) => delete form[k]);
  Object.assign(form, defaults(), row || {});
  if (kind === "users") {
    form.departmentId = row?.department_id;
    form.roleIds = [];
  }
  if (kind === "roles") form.menuIds = row?.menu_ids || [];
  if (kind === "menus") {
    form.parentId = row?.parent_id;
    form.sortOrder = row?.sort_order;
  }
  if (kind === "departments") {
    form.parentId = row?.parent_id;
    form.sortOrder = row?.sort_order;
  }
  dialog.value = true;
  if (kind === "roles") {
    await nextTick();
    tree.value?.setCheckedKeys(form.menuIds || []);
    expandNodes(tree.value?.store.root.childNodes || []);
  }
}
function expandNodes(nodes: any[]) {
  nodes.forEach((n) => {
    n.expand();
    expandNodes(n.childNodes || []);
  });
}
async function save() {
  if (kind === "roles" && tree.value)
    form.menuIds = [
      ...tree.value.getCheckedKeys(),
      ...tree.value.getHalfCheckedKeys(),
    ];
  if (editing.value) await http.put(`${path[kind]}/${editing.value.id}`, form);
  else await http.post(path[kind], form);
  ElMessage.success("保存成功");
  dialog.value = false;
  load();
}
async function remove(row: any) {
  await ElMessageBox.confirm(
    `确定删除“${row.name || row.nickname || row.title}”吗？此操作不可撤销。`,
    "删除确认",
    { type: "warning" },
  );
  await http.delete(`${path[kind]}/${row.id}`);
  ElMessage.success("删除成功");
  load();
}
async function forceLogout(row: any) {
  await ElMessageBox.confirm(
    `确定强制“${row.nickname || row.username}”的所有设备退出吗？`,
    "强制退出确认",
    { type: "warning" },
  );
  const result: any = await http.post(`/system/users/${row.id}/force-logout`);
  ElMessage.success(
    result.sessions > 0 ? `已终止 ${result.sessions} 个在线会话` : "该用户当前不在线",
  );
  load();
}
function display(v: any, key: string) {
  if (key === "status") return v ? "启用" : "停用";
  if (key === "online") return v ? "在线" : "离线";
  if (key.endsWith("_at")) return new Date(v).toLocaleString();
  return v ?? "—";
}
onMounted(() => {
  load();
  loadRefs();
});
</script>
<template>
  <div>
    <el-card shadow="never" class="data-card"
      ><div class="table-toolbar">
        <el-input
          v-model="keyword"
          :prefix-icon="Search"
          clearable
          placeholder="输入名称、编码或关键字搜索"
          class="table-search"
        />
        <div>
          <el-button type="primary" :icon="Plus" @click="open()">新建{{ title.replace("管理", "").replace("向量", "") }}</el-button
          ><el-button :icon="Download">导出</el-button
          ><el-button :icon="Refresh" @click="load">刷新</el-button>
        </div>
      </div>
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
        ><el-table-column label="操作" :width="kind === 'users' ? 245 : 150" fixed="right"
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
      <div class="table-footer">
        <span>已显示 {{ filtered.length }} 条数据</span
        ><el-pagination
          background
          layout="prev,pager,next"
          :total="filtered.length"
          :page-size="10"
        /></div></el-card
    ><el-dialog
      v-model="dialog"
      :title="`${editing ? '编辑' : '新建'}${title}`"
      width="680px"
      destroy-on-close
      ><el-form :model="form" label-position="top" class="entity-form"
        ><template v-if="kind === 'users'"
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
      ><template #footer
        ><el-button @click="dialog = false">取消</el-button
        ><el-button type="primary" @click="save">保存配置</el-button></template
      ></el-dialog
    >
  </div>
</template>
