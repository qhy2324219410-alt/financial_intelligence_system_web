<script setup lang="ts">
/**
 * 日志查看页面（登录日志 / 操作日志 / 模型对话日志）
 * 通过路由 meta.kind 区分日志类型：
 * - 按类型动态生成页面标题与表格列
 * - 支持关键字搜索、分页加载、查看详情抽屉、单条删除、清理 90 天前历史日志
 */
// Vue 响应式、生命周期与侦听 API
import { computed, onMounted, ref, watch } from "vue";
// 路由钩子：用于读取当前日志类型
import { useRoute } from "vue-router";
// Element Plus 图标组件
import { Delete, Refresh, Search, View } from "@element-plus/icons-vue";
// Element Plus 消息提示与确认框
import { ElMessage, ElMessageBox } from "element-plus";
// 封装好的 HTTP 请求实例
import http from "../api";
// 当前路由信息
const route = useRoute(),
  // 列表加载中标记
  loading = ref(false),
  // 当前页的日志记录
  records = ref<any[]>([]),
  // 日志总条数（用于分页）
  total = ref(0),
  // 当前页码
  page = ref(1),
  // 每页条数
  size = ref(20),
  // 搜索关键字
  keyword = ref(""),
  // 详情抽屉是否打开
  detail = ref(false),
  // 详情抽屉当前展示的日志记录
  current = ref<any>({});
// 当前日志类型：login 登录日志 / operation 操作日志 / chat 模型对话日志
const kind = computed(() => route.meta.kind as string),
  // 根据日志类型映射得到页面标题
  title = computed(
    () =>
      ((
        // 日志类型与中文标题的对应关系
        {
          login: "登录日志",
          operation: "操作日志",
          chat: "模型对话日志",
        } as any
      )[kind.value])
  );
// 根据日志类型生成表格列定义：[字段名, 列标题, 最小列宽]
const columns = computed(() =>
  // 登录日志列
  kind.value === "login"
    ? [
        ["username", "登录账号", 120],
        ["ip_address", "IP 地址", 145],
        ["status", "登录状态", 100],
        ["message", "登录结果", 160],
        ["user_agent", "客户端", 260],
        ["login_time", "登录时间", 180],
      ]
    // 操作日志列
    : kind.value === "operation"
    ? [
        ["username", "操作人", 110],
        ["module", "业务模块", 120],
        ["operation", "操作类型", 90],
        ["request_uri", "请求地址", 240],
        ["method", "方法", 75],
        ["status_code", "状态码", 85],
        ["duration_ms", "耗时(ms)", 95],
        ["operation_time", "操作时间", 180],
      ]
    // 模型对话日志列（默认分支）
    : [
        ["username", "用户", 100],
        ["model", "模型", 170],
        ["status", "状态", 90],
        ["request_content", "问题内容", 260],
        ["response_content", "模型回答", 280],
        ["total_tokens", "Tokens", 90],
        ["duration_ms", "耗时(ms)", 95],
        ["created_at", "对话时间", 180],
      ]
);
/**
 * 按当前日志类型、关键字与分页参数加载日志列表
 * 副作用：更新 loading 状态、records 与 total
 */
async function load() {
  // 开启加载状态
  loading.value = true;
  try {
    // 请求对应类型的日志分页接口
    const result: any = await http.get(`/logs/${kind.value}`, {
      params: { keyword: keyword.value, page: page.value, size: size.value },
    });
    // 写入当前页记录与总条数
    records.value = result.records;
    total.value = result.total;
  } finally {
    // 请求结束后关闭加载状态
    loading.value = false;
  }
}
/**
 * 删除单条日志
 * 参数：row 要删除的日志记录
 * 副作用：确认后调用删除接口，提示并刷新列表
 */
async function remove(row: any) {
  // 删除前二次确认
  await ElMessageBox.confirm("确认删除这条日志吗？", "删除确认", {
    type: "warning",
  });
  // 调用删除接口，成功后提示并刷新列表
  await http.delete(`/logs/${kind.value}/${row.id}`);
  ElMessage.success("删除成功");
  load();
}
/**
 * 清理当前日志类型下 90 天以前的历史日志
 * 副作用：确认后调用清理接口，提示清理条数并刷新列表
 */
async function clean() {
  // 清理前二次确认
  await ElMessageBox.confirm("将清理 90 天以前的日志，是否继续？", "日志清理", {
    type: "warning",
  });
  // 传入 beforeDays 参数指定只清理 90 天前的日志
  const result: any = await http.delete(`/logs/${kind.value}`, {
    params: { beforeDays: 90 },
  });
  // 提示清理结果并刷新列表
  ElMessage.success(`已清理 ${result.deleted} 条日志`);
  load();
}
/**
 * 打开详情抽屉并展示指定日志
 * 参数：row 要查看的日志记录
 */
function show(row: any) {
  // 记录当前日志并打开详情抽屉
  current.value = row;
  detail.value = true;
}
/**
 * 表格/详情中的字段格式化
 * 参数：value 原始值，key 字段名
 * 返回：空值显示为“-”，时间字段格式化为中文本地时间（24 小时制），其余原样返回
 */
function fmt(value: any, key: string) {
  // 空值占位
  if (value == null || value === "") return "-";
  // 时间字段转为中文日期时间字符串
  if (key.endsWith("_time") || key === "created_at")
    return new Date(value).toLocaleString("zh-CN", { hour12: false });
  // 其他字段原样返回
  return value;
}
// 路由切换到其他日志类型时：重置页码与关键字并重新加载
watch(kind, () => {
  page.value = 1;
  keyword.value = "";
  load();
});
// 页面挂载后加载当前类型的日志
onMounted(load);
</script>

<template>
  <div class="logs-page">
    <!-- 日志列表卡片：包含搜索工具栏、表格与分页 -->
    <el-card shadow="never" class="data-card">
      <!-- 工具栏：关键字搜索、查询/重置、清理历史日志 -->
      <div class="table-toolbar">
        <el-input
          v-model="keyword"
          clearable
          :prefix-icon="Search"
          placeholder="输入账号、IP、模块、内容搜索"
          class="table-search"
          @keyup.enter="
            page = 1;
            load();
          "
        />
        <div>
          <el-button
            type="primary"
            :icon="Search"
            @click="
              page = 1;
              load();
            "
            >查询</el-button
          ><el-button
            :icon="Refresh"
            @click="
              keyword = '';
              page = 1;
              load();
            "
            >重置</el-button
          ><el-button type="danger" plain :icon="Delete" @click="clean"
            >清理历史日志</el-button
          >
        </div>
      </div>
      <!-- 日志表格：列由 columns 根据日志类型动态生成，状态列以标签展示 -->
      <el-table v-loading="loading" :data="records" stripe
        ><el-table-column type="index" label="#" width="55" /><el-table-column
          v-for="column in columns"
          :key="column[0]"
          :prop="column[0] as string"
          :label="column[1] as string"
          :min-width="column[2] as number"
          show-overflow-tooltip
          ><template #default="{ row }"
            ><el-tag
              v-if="column[0] === 'status'"
              :type="
                row.status === true || row.status === 'SUCCESS'
                  ? 'success'
                  : 'danger'
              "
              effect="light"
              >{{
                row.status === true
                  ? "成功"
                  : row.status === false
                  ? "失败"
                  : row.status === "SUCCESS"
                  ? "成功"
                  : "失败"
              }}</el-tag
            ><span
              v-else
              >{{fmt(row[column[0] as string],column[0] as string)}}</span
            ></template
          ></el-table-column
        ><el-table-column label="操作" width="150" fixed="right"
          ><template #default="{ row }"
            ><el-button link type="primary" :icon="View" @click="show(row)"
              >详情</el-button
            ><el-button link type="danger" :icon="Delete" @click="remove(row)"
              >删除</el-button
            ></template
          ></el-table-column
        ></el-table
      >
      <!-- 分页区：总条数与页码切换 -->
      <div class="table-footer">
        <span>共 {{ total }} 条日志</span
        ><el-pagination
          v-model:current-page="page"
          v-model:page-size="size"
          background
          layout="total,prev,pager,next"
          :total="total"
          @current-change="load"
        />
      </div> </el-card
    ><!-- 详情抽屉：展示选中日志的全部字段，内容类字段保留换行排版 -->
    <el-drawer v-model="detail" :title="`${title}详情`" size="min(520px, 92vw)"
      ><el-descriptions :column="1" border
        ><el-descriptions-item
          v-for="column in columns"
          :key="column[0]"
          :label="column[1]"
        >
          <pre
            v-if="String(column[0]).includes('content')"
            >{{fmt(current[column[0] as string],column[0] as string)}}</pre
          >
          <span
            v-else
            >{{fmt(current[column[0] as string],column[0] as string)}}</span
          ></el-descriptions-item
        ><el-descriptions-item v-if="current.error_message" label="错误信息">{{
          current.error_message
        }}</el-descriptions-item></el-descriptions
      ></el-drawer
    >
  </div>
</template>
<style scoped>
/* 详情中长文本（问题/回答内容）的换行与排版样式 */
pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font: inherit;
  line-height: 1.7;
}
/* 详情抽屉正文区域内边距 */
.logs-page :deep(.el-drawer__body) {
  padding: 14px;
}
/* 详情描述的标签列固定宽度 */
.logs-page :deep(.el-descriptions__label) {
  width: 110px;
}
</style>
