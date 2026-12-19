<script setup lang="ts">
/**
 * LoginView —— 登录页面
 * 左侧为品牌视觉与平台特性介绍，右侧为登录表单（内置默认管理员账号方便演示）。
 * 提交后调用认证 store 的 login 获取 token 与用户信息，成功则跳转到 /dashboard。
 */
// 组合式 API：响应式对象与引用
import { reactive, ref } from "vue";
import { useRouter } from "vue-router";
// 全局认证 store（负责登录请求与用户状态保存）
import { useAuthStore } from "../stores/auth";
// 页面用到的 Element Plus 图标
import {
  User,
  Lock,
  Promotion,
  DataAnalysis,
  Key,
  Connection,
} from "@element-plus/icons-vue";
// 登录表单数据（预填默认管理员账号）、提交中状态、路由实例与认证 store
const form = reactive({ username: "admin", password: "Admin@123" }),
  loading = ref(false),
  router = useRouter(),
  auth = useAuthStore();
// 提交登录：调用认证接口成功后跳转到仪表盘首页，无论成功失败都关闭 loading
async function submit() {
  loading.value = true;
  try {
    await auth.login(form);
    router.push("/dashboard");
  } finally {
    loading.value = false;
  }
}
</script>
<template>
  <!-- 登录页：左侧品牌视觉区 + 右侧登录表单区 -->
  <div class="login-page">
    <!-- 左侧视觉区：品牌、宣传文案与平台特性 -->
    <div class="login-visual">
      <!-- 顶部品牌标识 -->
      <div class="visual-nav">
        <div class="brand-logo">F</div>
        <b>FinSight Enterprise</b>
      </div>
      <!-- 宣传文案区 -->
      <div class="visual-copy">
        <el-tag effect="dark" round>ENTERPRISE INTELLIGENCE PLATFORM</el-tag>
        <h1>数据驱动管理<br /><span>智能赋能决策</span></h1>
        <p>
          统一组织权限、企业知识与大模型能力，构建安全、可靠、可持续演进的数字化底座。
        </p>
        <!-- 平台特性列表：精细权限 / 智能洞察 / 模型开放 -->
        <div class="visual-features">
          <div>
            <el-icon><Key /></el-icon><b>精细权限</b><span>RBAC 安全体系</span>
          </div>
          <div>
            <el-icon><DataAnalysis /></el-icon><b>智能洞察</b
            ><span>运营数据总览</span>
          </div>
          <div>
            <el-icon><Connection /></el-icon><b>模型开放</b
            ><span>兼容主流 LLM</span>
          </div>
        </div>
      </div>
      <!-- 背景装饰网格 -->
      <div class="visual-grid"></div>
    </div>
    <!-- 右侧登录表单区 -->
    <div class="login-panel">
      <!-- 登录卡片 -->
      <div class="login-box">
        <!-- 移动端显示的顶部品牌 -->
        <div class="mobile-brand">
          <div class="brand-logo">F</div>
          <b>FinSight</b>
        </div>
        <span class="welcome">欢迎回来</span>
        <h2>登录企业管理平台</h2>
        <p>使用管理员分配的账号访问工作台</p>
        <!-- 登录表单：用户名、密码输入框，回车或点击按钮触发 submit -->
        <el-form size="large" @submit.prevent
          ><el-form-item
            ><el-input
              v-model="form.username"
              :prefix-icon="User"
              placeholder="用户名" /></el-form-item
          ><el-form-item
            ><el-input
              v-model="form.password"
              :prefix-icon="Lock"
              type="password"
              show-password
              placeholder="密码"
              @keyup.enter="submit"
          /></el-form-item>
          <!-- 登录选项：保持登录与忘记密码链接 -->
          <div class="login-options">
            <el-checkbox checked>保持登录</el-checkbox
            ><el-link type="primary">忘记密码</el-link>
          </div>
          <el-button
            type="primary"
            :loading="loading"
            class="submit"
            :icon="Promotion"
            @click="submit"
            >登录平台</el-button
          ></el-form
        >
        <!-- 默认演示账号提示 -->
        <div class="login-tip">默认管理员：admin / Admin@123</div>
      </div>
      <!-- 页脚版权信息 -->
      <footer>© 2026 FinSight Intelligence · 企业级安全架构</footer>
    </div>
  </div>
</template>
