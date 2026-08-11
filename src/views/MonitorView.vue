<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  Cpu,
  Coin,
  Connection,
  DataLine,
  Refresh,
  Monitor,
  Timer,
} from "@element-plus/icons-vue";
import http from "../api";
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
const memoryUsed = computed(() => data.value.server?.memoryUsage || 0);
function bytes(v: number) {
  if (!v) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(v) / Math.log(1024)), 4);
  return `${(v / 1024 ** i).toFixed(i > 1 ? 2 : 0)} ${u[i]}`;
}
function duration(v: number) {
  if (!v) return "0 秒";
  const s = Math.floor(v / 1000),
    d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  return `${d ? d + "天 " : ""}${h}小时 ${m}分钟`;
}
function color(v: number) {
  return v >= 90 ? "#f56c6c" : v >= 75 ? "#e6a23c" : "#20b486";
}
async function load() {
  loading.value = true;
  try {
    data.value = await http.get("/monitor/system");
  } finally {
    loading.value = false;
  }
}
function toggle(v: boolean) {
  clearInterval(timer.value);
  if (v) timer.value = window.setInterval(load, 5000);
}
onMounted(() => {
  load();
  toggle(true);
});
onBeforeUnmount(() => clearInterval(timer.value));
</script>
<template>
  <div class="monitor-page" v-loading="loading">
    <div class="monitor-hero">
      <div class="hero-copy">
        <div class="hero-eyebrow"><i></i> INFRASTRUCTURE OBSERVABILITY</div>
        <h1>系统运行监控中心</h1>
        <p>全链路掌握计算资源与基础设施健康状态</p>
        <div class="hero-meta">
          <span><i class="status-dot"></i>核心服务运行正常</span>
          <span>{{ data.server.hostname || "—" }}</span>
          <span>更新于 {{ data.timestamp ? new Date(data.timestamp).toLocaleTimeString('zh-CN',{hour12:false}) : '—' }}</span>
        </div>
      </div>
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
    <div class="monitor-summary">
      <el-card shadow="never"
        ><div class="metric-icon blue">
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
      ><el-card shadow="never"
        ><div class="metric-icon violet">
          <el-icon><DataLine /></el-icon>
        </div>
        <div>
          <span>内存压力估算</span><b>{{ memoryUsed }}%</b
          ><small
            >{{ bytes(data.server.usedMemory) }} /
            {{ bytes(data.server.totalMemory) }} · 可用 {{ bytes(data.server.freeMemory) }}</small
          >
        </div>
        <el-progress
          type="dashboard"
          :percentage="memoryUsed"
          :width="72"
          :stroke-width="7"
          :color="color(memoryUsed)" /></el-card
      ><el-card shadow="never"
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
      ><el-card shadow="never"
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
    <div class="monitor-grid">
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
      ><el-card shadow="never"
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
      ><el-card shadow="never"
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
      ><el-card shadow="never" class="disk-card"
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
