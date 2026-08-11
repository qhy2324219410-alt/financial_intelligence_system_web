<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import NavMenuTree from '../components/NavMenuTree.vue'
import ImChatWidget from '../components/ImChatWidget.vue'
import { Fold, Expand, Grid, Setting, Bell, Search, SwitchButton, ArrowDown, FullScreen, Refresh, Close, ChatDotRound } from '@element-plus/icons-vue'

const collapsed = ref(false)
const mobileMenu = ref(false)
const imWidget = ref<any>()
const imUnread = ref(0)
const route = useRoute()
const auth = useAuthStore()
const title = computed(() => route.meta.title as string)
const isMobile = () => window.matchMedia('(max-width:700px)').matches
const toggleMenu = () => isMobile() ? mobileMenu.value = !mobileMenu.value : collapsed.value = !collapsed.value

function buildTree(source: any[]) {
  const nodes = source.filter(x => x.type !== 'BUTTON').map(x => ({ ...x, children: [] }))
  const map = new Map(nodes.map(x => [Number(x.id), x]))
  const roots: any[] = []
  nodes.forEach(x => {
    const parent = x.parent_id == null ? null : map.get(Number(x.parent_id))
    if (parent) parent.children.push(x); else roots.push(x)
  })
  const sort = (items: any[]) => { items.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)); items.forEach(x => sort(x.children)) }
  sort(roots)
  return roots
}

const menuTree = computed(() => buildTree(auth.user.menus || []))
onMounted(() => { if (!auth.ready) auth.load() })
watch(() => route.fullPath, () => mobileMenu.value = false)
</script>

<template>
  <el-container class="admin jeecg-layout" :class="{ 'mobile-menu-open': mobileMenu }">
    <div v-if="mobileMenu" class="mobile-mask" @click="mobileMenu=false" />
    <el-aside :width="collapsed ? '64px' : '210px'" class="sidebar">
      <div class="brand"><div class="brand-logo">F</div><div v-show="!collapsed"><b>FinSight Boot</b><span>企业智能开发平台</span></div></div>
      <el-scrollbar><el-menu router :default-active="route.path" :collapse="collapsed" :collapse-transition="false" class="dynamic-menu"><NavMenuTree :items="menuTree" /></el-menu></el-scrollbar>
      <div class="side-user"><el-avatar :size="30">{{ auth.user.nickname?.slice(0,1) }}</el-avatar><div v-show="!collapsed"><b>{{ auth.user.nickname }}</b><span>{{ auth.user.department_name || '总部' }}</span></div><el-button v-show="!collapsed" text :icon="SwitchButton" @click="auth.logout" /></div>
    </el-aside>
    <el-container>
      <el-header class="topbar">
        <el-button text :icon="collapsed ? Expand : Fold" @click="toggleMenu" />
        <div class="mobile-title">{{ title }}</div>
        <div class="top-actions"><el-button circle text :icon="Search"/><el-button circle text :icon="FullScreen"/><el-badge :value="imUnread" :hidden="!imUnread" :max="99"><el-button circle text :icon="ChatDotRound" aria-label="即时通讯" @click="imWidget?.open()"/></el-badge><el-badge is-dot><el-button circle text :icon="Bell"/></el-badge><el-button circle text :icon="Setting"/><el-divider direction="vertical"/><el-dropdown><span class="account"><el-avatar :size="28">{{auth.user.nickname?.slice(0,1)}}</el-avatar><span>{{auth.user.nickname}}</span><el-icon><ArrowDown/></el-icon></span><template #dropdown><el-dropdown-menu><el-dropdown-item>个人中心</el-dropdown-item><el-dropdown-item>修改密码</el-dropdown-item><el-dropdown-item divided @click="auth.logout">退出登录</el-dropdown-item></el-dropdown-menu></template></el-dropdown></div>
      </el-header>
      <div class="multi-tabs"><router-link to="/dashboard" :class="{active:route.path==='/dashboard'}"><el-icon><Grid/></el-icon>首页</router-link><router-link v-if="route.path!='/dashboard'" :to="route.path" class="active">{{title}}<el-icon><Close/></el-icon></router-link><div class="tab-tools"><el-icon><Refresh/></el-icon></div></div>
      <el-main><router-view :key="route.fullPath"/></el-main>
    </el-container>
    <ImChatWidget ref="imWidget" :current-user="auth.user" @unread="imUnread=$event" />
  </el-container>
</template>
