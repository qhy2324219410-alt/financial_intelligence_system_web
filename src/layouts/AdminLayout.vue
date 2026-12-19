<script setup lang="ts">
/**
 * AdminLayout —— 后台管理整体布局
 * 结构：左侧可折叠（移动端为抽屉）侧边栏（品牌 + 动态菜单树 + 当前用户）、
 * 顶部工具栏（折叠按钮、快捷图标、账号下拉）、多页签栏、主内容区以及 IM 悬浮窗。
 * 职责：挂载时加载用户与菜单权限，路由切换时自动收起移动端菜单。
 */
// 组合式 API：响应式、生命周期与侦听
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
// 全局认证状态：当前用户信息、菜单权限及登录/登出逻辑
import { useAuthStore } from "../stores/auth";
// 侧边栏动态菜单树（递归组件）与即时通讯悬浮窗
import NavMenuTree from "../components/NavMenuTree.vue";
import ImChatWidget from "../components/ImChatWidget.vue";
// 工具栏与侧边栏使用的 Element Plus 图标
import {
  Fold,
  Expand,
  Grid,
  Setting,
  Bell,
  Search,
  SwitchButton,
  ArrowDown,
  FullScreen,
  Refresh,
  Close,
  ChatDotRound,
} from "@element-plus/icons-vue";

// 桌面端侧边栏是否折叠为仅图标模式
const collapsed = ref(false);
// 移动端侧边栏抽屉是否展开
const mobileMenu = ref(false);
// IM 悬浮窗组件实例引用，用于调用其 open() 打开会话窗口
const imWidget = ref<any>();
// IM 未读消息数，用于顶部工具栏角标显示
const imUnread = ref(0);
const route = useRoute();
const auth = useAuthStore();
// 当前路由 meta 中配置的页面标题，用于移动端标题和页签显示
const title = computed(() => route.meta.title as string);
// 判断当前是否为移动端视口（宽度不超过 700px）
const isMobile = () => window.matchMedia("(max-width:700px)").matches;
// 切换菜单：移动端开合抽屉，桌面端切换折叠/展开
const toggleMenu = () =>
  isMobile()
    ? (mobileMenu.value = !mobileMenu.value)
    : (collapsed.value = !collapsed.value);

/**
 * 将后端返回的扁平菜单列表组装成树形结构
 * @param source 扁平菜单数组（含 id、parent_id、sort_order、type 等字段）
 * @returns 已按 sort_order 升序排列的根节点数组，子节点存放在 children 中
 */
function buildTree(source: any[]) {
  // 过滤掉按钮类型（BUTTON）的菜单，只保留可在侧边栏展示的菜单节点
  const nodes = source
    .filter((x) => x.type !== "BUTTON")
    .map((x) => ({ ...x, children: [] }));
  const map = new Map(nodes.map((x) => [Number(x.id), x]));
  const roots: any[] = [];
  nodes.forEach((x) => {
    const parent = x.parent_id == null ? null : map.get(Number(x.parent_id));
    // 能通过 parent_id 找到父节点则挂到其 children 下，否则作为根节点
    if (parent) parent.children.push(x);
    else roots.push(x);
  });
  // 递归按 sort_order 升序排序，保证同级菜单顺序稳定
  const sort = (items: any[]) => {
    items.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    items.forEach((x) => sort(x.children));
  };
  sort(roots);
  return roots;
}

// 根据当前用户拥有的菜单权限动态生成侧边栏菜单树
const menuTree = computed(() => buildTree(auth.user.menus || []));
// 组件挂载后，若尚未加载用户信息，则请求用户资料与菜单权限
onMounted(() => {
  if (!auth.ready) auth.load();
});
// 监听路由完整路径变化，切换页面时自动收起移动端侧边栏抽屉
watch(
  () => route.fullPath,
  () => (mobileMenu.value = false)
);
</script>

<template>
  <!-- 后台整体布局：侧边栏 + 顶栏/页签/内容区，末尾挂载 IM 悬浮窗 -->
  <el-container
    class="admin jeecg-layout"
    :class="{ 'mobile-menu-open': mobileMenu }"
  >
    <!-- 移动端抽屉打开时的半透明遮罩，点击可关闭侧边栏 -->
    <div v-if="mobileMenu" class="mobile-mask" @click="mobileMenu = false" />
    <!-- 左侧边栏：宽度随折叠状态在 64px 与 210px 之间切换 -->
    <el-aside :width="collapsed ? '64px' : '210px'" class="sidebar">
      <!-- 品牌区：折叠时仅保留 Logo 图标 -->
      <div class="brand">
        <div class="brand-logo">F</div>
        <div v-show="!collapsed">
          <b>FinSight Boot</b><span>企业智能开发平台</span>
        </div>
      </div>
      <!-- 动态菜单区：根据用户权限渲染菜单树，router 模式点击即跳转路由 -->
      <el-scrollbar
        ><el-menu
          router
          :default-active="route.path"
          :collapse="collapsed"
          :collapse-transition="false"
          class="dynamic-menu"
          ><NavMenuTree :items="menuTree" /></el-menu
      ></el-scrollbar>
      <!-- 侧边栏底部：当前登录用户头像、昵称、部门及退出按钮 -->
      <div class="side-user">
        <el-avatar :size="30">{{ auth.user.nickname?.slice(0, 1) }}</el-avatar>
        <div v-show="!collapsed">
          <b>{{ auth.user.nickname }}</b
          ><span>{{ auth.user.department_name || "总部" }}</span>
        </div>
        <el-button
          v-show="!collapsed"
          text
          :icon="SwitchButton"
          @click="auth.logout"
        />
      </div>
    </el-aside>
    <el-container>
      <!-- 顶部工具栏 -->
      <el-header class="topbar">
        <!-- 侧边栏折叠/展开切换按钮，图标随折叠状态变化 -->
        <el-button text :icon="collapsed ? Expand : Fold" @click="toggleMenu" />
        <!-- 移动端显示当前页面标题 -->
        <div class="mobile-title">{{ title }}</div>
        <!-- 右侧快捷操作区：搜索、全屏、IM（带未读角标）、通知、设置、账号下拉 -->
        <div class="top-actions">
          <el-button circle text :icon="Search" /><el-button
            circle
            text
            :icon="FullScreen"
          /><!-- IM 入口：带未读消息数角标，点击打开 IM 悬浮窗 --><el-badge :value="imUnread" :hidden="!imUnread" :max="99"
            ><el-button
              circle
              text
              :icon="ChatDotRound"
              aria-label="即时通讯"
              @click="imWidget?.open()" /></el-badge
          ><el-badge is-dot><el-button circle text :icon="Bell" /></el-badge
          ><el-button circle text :icon="Setting" /><el-divider
            direction="vertical"
          /><!-- 账号下拉菜单：个人中心 / 修改密码 / 退出登录 --><el-dropdown
            ><span class="account"
              ><el-avatar :size="28">{{
                auth.user.nickname?.slice(0, 1)
              }}</el-avatar
              ><span>{{ auth.user.nickname }}</span
              ><el-icon><ArrowDown /></el-icon></span
            ><template #dropdown
              ><el-dropdown-menu
                ><el-dropdown-item>个人中心</el-dropdown-item
                ><el-dropdown-item>修改密码</el-dropdown-item
                ><el-dropdown-item divided @click="auth.logout"
                  >退出登录</el-dropdown-item
                ></el-dropdown-menu
              ></template
            ></el-dropdown
          >
        </div>
      </el-header>
      <!-- 多页签栏：固定显示首页，非首页时追加当前路由页签 -->
      <div class="multi-tabs">
        <router-link
          to="/dashboard"
          :class="{ active: route.path === '/dashboard' }"
          ><el-icon><Grid /></el-icon>首页</router-link
        ><router-link
          v-if="route.path != '/dashboard'"
          :to="route.path"
          class="active"
          >{{ title }}<el-icon><Close /></el-icon
        ></router-link>
        <!-- 页签工具区（刷新图标） -->
        <div class="tab-tools">
          <el-icon><Refresh /></el-icon>
        </div>
      </div>
      <!-- 主内容区：以完整路径为 key 渲染路由页面，路径变化时重建组件 -->
      <el-main><router-view :key="route.fullPath" /></el-main>
    </el-container>
    <!-- IM 即时通讯悬浮窗：传入当前用户，未读数通过 unread 事件同步 -->
    <ImChatWidget
      ref="imWidget"
      :current-user="auth.user"
      @unread="imUnread = $event"
    />
  </el-container>
</template>
