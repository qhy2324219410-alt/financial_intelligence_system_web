<script setup lang="ts">
/**
 * DashboardView —— 仪表盘 / 运营工作台首页
 * 展示四项概览指标（系统用户、权限角色、模型服务状态、知识文档数量）、
 * 业务访问趋势图（静态示例 SVG）与系统健康度列表；挂载时并发请求接口统计数量。
 */
// 组合式 API：生命周期与响应式引用
import { onMounted, ref } from "vue";
// 项目统一的 HTTP 请求封装
import http from "../api";
// 页面展示用到的 Element Plus 图标
import {
  User,
  Avatar,
  Collection,
  Cpu,
  TrendCharts,
  ArrowUp,
  MoreFilled,
  Plus,
} from "@element-plus/icons-vue";
// 首页统计指标：系统用户数、权限角色数、知识文档数
const stats = ref({ users: 0, roles: 0, knowledge: 0 });
// 挂载后并行请求用户、角色、知识库接口，以返回列表长度填充统计卡片
onMounted(async () => {
  const [u, r, k]: any = await Promise.all([
    http.get("/system/users"),
    http.get("/system/roles"),
    http.get("/ai/knowledge"),
  ]);
  stats.value = { users: u.length, roles: r.length, knowledge: k.length };
});
</script>
<template>
  <!-- 仪表盘 / 运营工作台页面 -->
  <div class="dashboard">
    <!-- 页头：标题、欢迎语与“创建任务”按钮 -->
    <div class="page-heading">
      <div>
        <h1>运营工作台</h1>
        <p>欢迎回来，以下是企业系统今日运行概览</p>
      </div>
      <el-button type="primary" :icon="Plus">创建任务</el-button>
    </div>
    <!-- 指标卡片区：系统用户 / 权限角色 / 模型服务 / 知识文档 -->
    <div class="stat-grid">
      <!-- 系统用户数统计卡片 -->
      <div class="stat-card">
        <div class="stat-icon blue">
          <el-icon><User /></el-icon>
        </div>
        <div>
          <span>系统用户</span><b>{{ stats.users }}</b
          ><small class="up"
            ><el-icon><ArrowUp /></el-icon> 正常运行</small
          >
        </div>
      </div>
      <!-- 权限角色数统计卡片 -->
      <div class="stat-card">
        <div class="stat-icon violet">
          <el-icon><Avatar /></el-icon>
        </div>
        <div>
          <span>权限角色</span><b>{{ stats.roles }}</b
          ><small>RBAC 权限组</small>
        </div>
      </div>
      <!-- 模型服务状态卡片（当前展示为静态“在线”） -->
      <div class="stat-card">
        <div class="stat-icon green">
          <el-icon><Cpu /></el-icon>
        </div>
        <div>
          <span>模型服务</span><b>在线</b><small class="up">服务状态正常</small>
        </div>
      </div>
      <!-- 知识文档数量统计卡片 -->
      <div class="stat-card">
        <div class="stat-icon orange">
          <el-icon><Collection /></el-icon>
        </div>
        <div>
          <span>知识文档</span><b>{{ stats.knowledge }}</b
          ><small>已向量化</small>
        </div>
      </div>
    </div>
    <!-- 下方栅格：左侧访问趋势卡片，右侧系统健康度卡片 -->
    <div class="dashboard-grid">
      <!-- 业务访问趋势卡片：使用静态 SVG 绘制的示例面积折线图 -->
      <el-card class="trend-card" shadow="never"
        ><template #header
          ><div class="card-title">
            <div><b>业务访问趋势</b><span>最近 7 天平台访问情况</span></div>
            <el-button text :icon="MoreFilled" /></div
        ></template>
        <div class="fake-chart">
          <!-- 纵轴刻度 -->
          <div class="chart-y">
            <span>800</span><span>600</span><span>400</span><span>200</span
            ><span>0</span>
          </div>
          <!-- 折线图主体：渐变填充区域 + 折线描边 -->
          <svg viewBox="0 0 800 260" preserveAspectRatio="none">
            <defs>
              <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#4f7cff" stop-opacity=".28" />
                <stop offset="1" stop-color="#4f7cff" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 210 C70 190,100 130,170 150 S270 220,340 135 S440 90,510 115 S620 160,690 70 S760 75,800 40 L800 260 L0 260Z"
              fill="url(#area)"
            />
            <path
              d="M0 210 C70 190,100 130,170 150 S270 220,340 135 S440 90,510 115 S620 160,690 70 S760 75,800 40"
              fill="none"
              stroke="#4f7cff"
              stroke-width="3"
            />
          </svg>
          <!-- 横轴：星期 -->
          <div class="chart-x">
            <span>周一</span><span>周二</span><span>周三</span><span>周四</span
            ><span>周五</span><span>周六</span><span>周日</span>
          </div>
        </div></el-card
      ><!-- 系统健康度卡片：展示核心服务的运行状态与指标 --><el-card shadow="never"
        ><template #header
          ><div class="card-title">
            <div><b>系统健康度</b><span>核心服务实时状态</span></div>
            <el-tag type="success" round>全部正常</el-tag>
          </div></template
        >
        <!-- 健康度列表：每项包含绿点指示灯、服务名称与当前指标值 -->
        <div class="health-list">
          <div>
            <span><i></i>API 网关</span><b>99.99%</b>
          </div>
          <div>
            <span><i></i>PostgreSQL</span><b>12 ms</b>
          </div>
          <div>
            <span><i></i>Redis 缓存</span><b>3 ms</b>
          </div>
          <div>
            <span><i></i>向量检索</span><b>正常</b>
          </div>
        </div></el-card
      >
    </div>
  </div>
</template>
