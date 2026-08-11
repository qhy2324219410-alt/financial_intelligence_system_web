import { createRouter, createWebHistory } from "vue-router";
import Layout from "../layouts/AdminLayout.vue";
import Login from "../views/LoginView.vue";
import Dashboard from "../views/DashboardView.vue";
import Management from "../views/ManagementView.vue";
import MenuManagement from "../views/MenuManagementView.vue";
import Chat from "../views/ChatView.vue";
import ModelSettings from "../views/ModelSettingsView.vue";
import Logs from "../views/LogsView.vue";
import MonitorView from "../views/MonitorView.vue";
import StorageSettings from "../views/StorageSettingsView.vue";
import FileManagement from "../views/FileManagementView.vue";
import WorkflowView from "../views/WorkflowView.vue";
import KnowledgeBaseView from "../views/KnowledgeBaseView.vue";
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/login", component: Login },
    {
      path: "/",
      component: Layout,
      redirect: "/dashboard",
      children: [
        { path: "dashboard", component: Dashboard, meta: { title: "工作台" } },
        {
          path: "system/users",
          component: Management,
          meta: { title: "用户管理", kind: "users" },
        },
        {
          path: "system/roles",
          component: Management,
          meta: { title: "角色管理", kind: "roles" },
        },
        {
          path: "system/menus",
          component: MenuManagement,
          meta: { title: "菜单管理" },
        },
        {
          path: "system/departments",
          component: Management,
          meta: { title: "部门管理", kind: "departments" },
        },
        { path: "ai/chat", component: Chat, meta: { title: "模型对话" } },
        {
          path: "ai/knowledge",
          component: KnowledgeBaseView,
          meta: { title: "知识库", kind: "knowledge" },
        },
        {
          path: "ai/settings",
          component: ModelSettings,
          meta: { title: "模型设置" },
        },
        {
          path: "logs/login",
          component: Logs,
          meta: { title: "登录日志", kind: "login" },
        },
        {
          path: "logs/operation",
          component: Logs,
          meta: { title: "操作日志", kind: "operation" },
        },
        {
          path: "logs/chat",
          component: Logs,
          meta: { title: "模型对话日志", kind: "chat" },
        },
        {
          path: "monitor/system",
          component: MonitorView,
          meta: { title: "系统监控" },
        },
        { path: "files", component: FileManagement, meta: { title: "文件管理" } },
        { path: "settings/storage", component: StorageSettings, meta: { title: "文件设置" } },
        { path: "workflow/definitions", component: WorkflowView, meta: { title: "流程定义", kind: "definitions" } },
        { path: "workflow/instances", component: WorkflowView, meta: { title: "流程实例", kind: "instances" } },
        { path: "workflow/tasks", component: WorkflowView, meta: { title: "我的待办", kind: "tasks" } },
      ],
    },
  ],
});
router.beforeEach((to) => {
  if (to.path != "/login" && !localStorage.getItem("fis_token"))
    return "/login";
  if (to.path === "/login" && localStorage.getItem("fis_token"))
    return "/dashboard";
});
export default router;
