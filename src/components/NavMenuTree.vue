<script setup lang="ts">
/**
 * NavMenuTree —— 侧边栏动态菜单树（递归组件）
 * 接收菜单树节点数组：有 children 的目录渲染为可展开的 el-sub-menu 并递归调用自身；
 * 普通页面菜单渲染为 el-menu-item，index 使用路由 path 以配合父级 el-menu 的 router 模式。
 */
// 菜单图标映射用到的 Element Plus 图标
import {
  Grid,
  User,
  Avatar,
  Menu,
  OfficeBuilding,
  ChatDotRound,
  Collection,
  Setting,
  Folder,
  Document,
} from "@element-plus/icons-vue";
// 显式声明组件名，便于递归调用自身与调试
defineOptions({ name: "NavMenuTree" });
// 父组件传入的菜单树节点数组
defineProps<{ items: any[] }>();
// 后端菜单 icon 字段到 Element Plus 图标组件的映射表
const icons: any = {
  dashboard: Grid,
  users: User,
  shield: Avatar,
  menu: Menu,
  building: OfficeBuilding,
  message: ChatDotRound,
  database: Collection,
  settings: Setting,
};
/**
 * 解析菜单项应展示的图标组件
 * @param name 菜单配置的图标标识
 * @param type 菜单类型（DIRECTORY 为目录，其余为普通页面）
 * @returns 匹配到的图标组件；未匹配时目录用 Folder，普通菜单用 Document
 */
const iconOf = (name: string, type: string) =>
  icons[name] || (type === "DIRECTORY" ? Folder : Document);
</script>
<template>
  <!-- 遍历菜单节点：有子节点的渲染为目录（可展开并递归），否则渲染为可点击的菜单项 -->
  <template v-for="item in items" :key="item.id"
    ><!-- 目录节点：带标题图标与子菜单，递归渲染其 children --><el-sub-menu v-if="item.children?.length" :index="`menu-${item.id}`"
      ><template #title
        ><el-icon><component :is="iconOf(item.icon, item.type)" /></el-icon
        ><span>{{ item.name }}</span></template
      ><NavMenuTree :items="item.children" /></el-sub-menu
    ><el-menu-item
      v-else-if="item.type !== 'BUTTON' && item.path"
      :index="item.path"
      ><el-icon><component :is="iconOf(item.icon, item.type)" /></el-icon
      ><template #title>{{ item.name }}</template></el-menu-item
    ></template
  >
</template>
