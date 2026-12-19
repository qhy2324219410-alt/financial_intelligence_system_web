<script setup lang="ts">
/**
 * MonitorView 系统运行监控页面组件
 * 主要功能：
 * 1. 请求后端 /monitor/system 接口获取服务器、JVM、Redis、数据库、磁盘等监控指标
 * 2. 顶部横幅展示主机名、最近更新时间，以及 5 秒自动刷新开关和手动刷新按钮
 * 3. 核心指标卡片展示 CPU、内存压力、Redis、PostgreSQL 状态
 * 4. 详情区展示服务器与 JVM、Redis 运行详情、PostgreSQL 运行详情、磁盘空间
 */
// 导入 Vue 组合式 API：computed 计算属性、onBeforeUnmount/onMounted 生命周期钩子、ref 响应式引用
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
// 导入 Element Plus 图标：CPU、数据库、连接、数据线、刷新、显示器、计时器
import {
  Cpu,
  Coin,
  Connection,
  DataLine,
  Refresh,
  Monitor,
  Timer,
} from "@element-plus/icons-vue";
// 导入封装好的 HTTP 请求实例
import http from "../api";
// 监控数据（server 服务器指标、jvm JVM 指标、disks 磁盘挂载点列表、redis Redis 状态、database 数据库状态）
// 以及页面状态：loading 加载中、auto 自动刷新开关、timer 自动刷新定时器句柄
const data = ref<any>({
    server: {},
    jvm: {},
    disks: [],
    redis: {},
    database: {},
  }),
  loading = ref(false),
  auto = ref(true),
  timer = ref<number>();
// 内存压力估算百分比（取自服务器指标的 memoryUsage 字段）
const memoryUsed = computed(() => data.value.server?.memoryUsage || 0);
/**
 * 将字节数格式化为可读的容量字符串
 * @param v 字节数
 * @returns 如 "0 B"、"512 KB"、"1.50 GB"
 */
function bytes(v: number) {
  if (!v) return "0 B";
  // 单位数组与以 1024 为底的数量级（最大到 TB）
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(v) / Math.log(1024)), 4);
  // 大于 MB 时保留两位小数，其余取整
  return `${(v / 1024 ** i).toFixed(i > 1 ? 2 : 0)} ${u[i]}`;
}
/**
 * 将毫秒时长格式化为“X天 Y小时 Z分钟”
 * @param v 毫秒数
 * @returns 如 "2天 3小时 5分钟"
 */
function duration(v: number) {
  if (!v) return "0 秒";
  // 逐级换算为天、小时、分钟
  const s = Math.floor(v / 1000),
    d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  return `${d ? d + "天 " : ""}${h}小时 ${m}分钟`;
}
/**
 * 根据资源使用率返回进度条/文字颜色（>=90 红色告警，>=75 橙色预警，其余绿色正常）
 * @param v 使用率百分比
 */
function color(v: number) {
  return v >= 90 ? "#f56c6c" : v >= 75 ? "#e6a23c" : "#20b486";
}
// 请求 /monitor/system 接口拉取最新监控数据，并维护 loading 状态
async function load() {
  loading.value = true;
  try {
    data.value = await http.get("/monitor/system");
  } finally {
    loading.value = false;
  }
}
/**
 * 开启/关闭 5 秒自动刷新
 * @param v 是否自动刷新（来自 el-switch 的绑定值）
 */
function toggle(v: boolean) {
  // 先清除旧定时器，避免重复叠加
  clearInterval(timer.value);
  if (v) timer.value = window.setInterval(load, 5000);
}
// 组件挂载时立即加载一次数据，并默认开启自动刷新
onMounted(() => {
  load();
  toggle(true);
});
// 组件卸载前清除定时器，避免销毁后仍持续请求
onBeforeUnmount(() => clearInterval(timer.value));
</script>
<template>
  <!-- 监控页面根容器，loading 时显示加载遮罩 -->
  <div class="monitor-page" v-loading="loading">
    <!-- 顶部横幅：页面标题、主机名与最近更新时间、自动刷新开关、手动刷新按钮 -->
    <div class="monitor-hero">
      <!-- 左侧标题与运行状态概要 -->
      <div class="hero-copy">
        <div class="hero-eyebrow"><i></i> INFRASTRUCTURE OBSERVABILITY</div>
        <h1>系统运行监控中心</h1>
        <p>全链路掌握计算资源与基础设施健康状态</p>
        <div class="hero-meta">
          <span><i class="status-dot"></i>核心服务运行正常</span>
          <span>{{ data.server.hostname || "—" }}</span>
          <span
            >更新于
            {{
              data.timestamp
                ? new Date(data.timestamp).toLocaleTimeString("zh-CN", {
                    hour12: false,
                  })
                : "—"
            }}</span
          >
        </div>
      </div>
      <!-- 右侧操作区：5 秒自动刷新开关与手动刷新按钮 -->
      <div class="monitor-actions">
        <span
          ><el-icon><Timer /></el-icon> 5 秒刷新</span
        ><el-switch v-model="auto" @change="toggle" /><el-button
          :icon="Refresh"
          @click="load"
          >刷新数据</el-button
        >
      </div>
    </div>
    <!-- 核心指标卡片区：CPU、内存压力、Redis、PostgreSQL 四项概览 -->
    <div class="monitor-summary">
      <el-card shadow="never"
        ><!-- 系统 CPU 卡片：使用率、核心数、进程占用及仪表盘进度 -->
        <div class="metric-icon blue">
          <el-icon><Cpu /></el-icon>
        </div>
        <div>
          <span>系统 CPU</span><b>{{ data.server.cpuUsage || 0 }}%</b
          ><small
            >{{ data.server.processors || 0 }} 核 · 进程
            {{ data.server.processCpuUsage || 0 }}%</small
          >
        </div>
        <el-progress
          type="dashboard"
          :percentage="data.server.cpuUsage || 0"
          :width="72"
          :stroke-width="7"
          :color="color(data.server.cpuUsage)" /></el-card
      ><!-- 内存压力估算卡片：使用百分比及已用/总量/可用内存 -->
      <el-card shadow="never"
        ><div class="metric-icon violet">
          <el-icon><DataLine /></el-icon>
        </div>
        <div>
          <span>内存压力估算</span><b>{{ memoryUsed }}%</b
          ><small
            >{{ bytes(data.server.usedMemory) }} /
            {{ bytes(data.server.totalMemory) }} · 可用
            {{ bytes(data.server.freeMemory) }}</small
          >
        </div>
        <el-progress
          type="dashboard"
          :percentage="memoryUsed"
          :width="72"
          :stroke-width="7"
          :color="color(memoryUsed)" /></el-card
      ><!-- Redis 状态卡片：连接状态、客户端数、Key 数量 -->
      <el-card shadow="never"
        ><div class="metric-icon green">
          <el-icon><Connection /></el-icon>
        </div>
        <div>
          <span>Redis</span
          ><b :class="data.redis.status === 'UP' ? 'healthy' : 'danger'">{{
            data.redis.status === "UP" ? "运行正常" : "连接异常"
          }}</b
          ><small
            >{{ data.redis.connectedClients || 0 }} 客户端 ·
            {{ data.redis.keys || 0 }} Keys</small
          >
        </div>
        <el-tag
          :type="data.redis.status === 'UP' ? 'success' : 'danger'"
          effect="dark"
          round
          >{{ data.redis.status }}</el-tag
        ></el-card
      ><!-- PostgreSQL 状态卡片：连接状态与当前连接数/最大连接数 -->
      <el-card shadow="never"
        ><div class="metric-icon orange">
          <el-icon><Coin /></el-icon>
        </div>
        <div>
          <span>PostgreSQL</span
          ><b :class="data.database.status === 'UP' ? 'healthy' : 'danger'">{{
            data.database.status === "UP" ? "运行正常" : "连接异常"
          }}</b
          ><small
            >{{ data.database.connections || 0 }} /
            {{ data.database.maxConnections || 0 }} 连接</small
          >
        </div>
        <el-tag
          :type="data.database.status === 'UP' ? 'success' : 'danger'"
          effect="dark"
          round
          >{{ data.database.status }}</el-tag
        ></el-card
      >
    </div>
    <!-- 详情网格：服务器与 JVM、Redis 运行详情、PostgreSQL 运行详情、磁盘空间 -->
    <div class="monitor-grid">
      <!-- 服务器与 JVM 卡片：操作系统、IP、架构、负载、Java 版本、运行时间、堆内存、线程数 -->
      <el-card shadow="never"
        ><template #header
          ><div class="monitor-card-title">
            <span
              ><el-icon><Monitor /></el-icon>服务器与 JVM</span
            ><el-tag effect="plain">{{ data.server.hostname }}</el-tag>
          </div></template
        >
        <div class="detail-grid">
          <div>
            <span>操作系统</span><b>{{ data.server.os }}</b>
          </div>
          <div>
            <span>服务器 IP</span><b>{{ data.server.ip }}</b>
          </div>
          <div>
            <span>系统架构</span><b>{{ data.server.arch }}</b>
          </div>
          <div>
            <span>系统负载</span><b>{{ data.server.loadAverage }}</b>
          </div>
          <div>
            <span>Java 版本</span><b>{{ data.jvm.javaVersion }}</b>
          </div>
          <div>
            <span>JVM 运行时间</span><b>{{ duration(data.jvm.uptime) }}</b>
          </div>
          <div>
            <span>堆内存</span
            ><b
              >{{ bytes(data.jvm.heapUsed) }} / {{ bytes(data.jvm.heapMax) }}</b
            ><el-progress
              :percentage="data.jvm.heapUsage || 0"
              :color="color(data.jvm.heapUsage)"
            />
          </div>
          <div>
            <span>线程数量</span
            ><b>{{ data.jvm.threads }}（峰值 {{ data.jvm.peakThreads }}）</b>
          </div>
        </div></el-card
      ><!-- Redis 运行详情卡片：版本、运行模式、已用内存、连接客户端、累计命令、运行时长 -->
      <el-card shadow="never"
        ><template #header
          ><div class="monitor-card-title">
            <span
              ><el-icon><Connection /></el-icon>Redis 运行详情</span
            ><el-tag
              :type="data.redis.status === 'UP' ? 'success' : 'danger'"
              >{{ data.redis.status }}</el-tag
            >
          </div></template
        >
        <div class="detail-list">
          <div>
            <span>Redis 版本</span><b>{{ data.redis.version || "-" }}</b>
          </div>
          <div>
            <span>运行模式</span><b>{{ data.redis.mode || "-" }}</b>
          </div>
          <div>
            <span>已用内存</span
            ><b>{{
              data.redis.usedMemoryHuman || bytes(data.redis.usedMemory)
            }}</b>
          </div>
          <div>
            <span>连接客户端</span><b>{{ data.redis.connectedClients || 0 }}</b>
          </div>
          <div>
            <span>累计命令</span
            ><b>{{ (data.redis.totalCommands || 0).toLocaleString() }}</b>
          </div>
          <div>
            <span>运行时长</span
            ><b>{{ duration((data.redis.uptimeSeconds || 0) * 1000) }}</b>
          </div>
        </div></el-card
      ><!-- PostgreSQL 运行详情卡片：数据库名、服务版本、容量、连接数、活跃连接、累计事务 -->
      <el-card shadow="never"
        ><template #header
          ><div class="monitor-card-title">
            <span
              ><el-icon><Coin /></el-icon>PostgreSQL 运行详情</span
            ><el-tag
              :type="data.database.status === 'UP' ? 'success' : 'danger'"
              >{{ data.database.status }}</el-tag
            >
          </div></template
        >
        <div class="detail-list">
          <div>
            <span>数据库</span><b>{{ data.database.database || "-" }}</b>
          </div>
          <div>
            <span>服务版本</span><b>{{ data.database.version || "-" }}</b>
          </div>
          <div>
            <span>数据库容量</span><b>{{ bytes(data.database.size) }}</b>
          </div>
          <div>
            <span>当前连接</span
            ><b
              >{{ data.database.connections || 0 }} /
              {{ data.database.maxConnections || 0 }}</b
            >
          </div>
          <div>
            <span>活跃连接</span
            ><b>{{ data.database.activeConnections || 0 }}</b>
          </div>
          <div>
            <span>累计事务</span
            ><b>{{ (data.database.transactions || 0).toLocaleString() }}</b>
          </div>
        </div></el-card
      ><!-- 磁盘空间卡片：逐个挂载点展示路径、已用/总量/剩余、使用率进度条 -->
      <el-card shadow="never" class="disk-card"
        ><template #header
          ><div class="monitor-card-title">
            <span
              ><el-icon><DataLine /></el-icon>磁盘空间</span
            ><el-tag effect="plain">{{ data.disks.length }} 个挂载点</el-tag>
          </div></template
        >
        <div v-for="disk in data.disks" :key="disk.path" class="disk-row">
          <div>
            <b>{{ disk.path }}</b
            ><span
              >{{ bytes(disk.used) }} / {{ bytes(disk.total) }}，剩余
              {{ bytes(disk.free) }}</span
            >
          </div>
          <strong :style="{ color: color(disk.usage) }"
            >{{ disk.usage }}%</strong
          ><el-progress
            :percentage="disk.usage"
            :color="color(disk.usage)"
            :show-text="false"
          /></div
      ></el-card>
    </div>
  </div>
</template>
