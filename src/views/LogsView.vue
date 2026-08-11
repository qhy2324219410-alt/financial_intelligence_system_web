<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { Delete, Refresh, Search, View } from "@element-plus/icons-vue";
import { ElMessage, ElMessageBox } from "element-plus";
import http from "../api";
const route=useRoute(),loading=ref(false),records=ref<any[]>([]),total=ref(0),page=ref(1),size=ref(20),keyword=ref(""),detail=ref(false),current=ref<any>({});
const kind=computed(()=>route.meta.kind as string),title=computed(()=>({login:"登录日志",operation:"操作日志",chat:"模型对话日志"}as any)[kind.value]);
const columns=computed(()=>kind.value==="login"?[["username","登录账号",120],["ip_address","IP 地址",145],["status","登录状态",100],["message","登录结果",160],["user_agent","客户端",260],["login_time","登录时间",180]]:kind.value==="operation"?[["username","操作人",110],["module","业务模块",120],["operation","操作类型",90],["request_uri","请求地址",240],["method","方法",75],["status_code","状态码",85],["duration_ms","耗时(ms)",95],["operation_time","操作时间",180]]:[["username","用户",100],["model","模型",170],["status","状态",90],["request_content","问题内容",260],["response_content","模型回答",280],["total_tokens","Tokens",90],["duration_ms","耗时(ms)",95],["created_at","对话时间",180]]);
async function load(){loading.value=true;try{const result:any=await http.get(`/logs/${kind.value}`,{params:{keyword:keyword.value,page:page.value,size:size.value}});records.value=result.records;total.value=result.total}finally{loading.value=false}}
async function remove(row:any){await ElMessageBox.confirm("确认删除这条日志吗？","删除确认",{type:"warning"});await http.delete(`/logs/${kind.value}/${row.id}`);ElMessage.success("删除成功");load()}
async function clean(){await ElMessageBox.confirm("将清理 90 天以前的日志，是否继续？","日志清理",{type:"warning"});const result:any=await http.delete(`/logs/${kind.value}`,{params:{beforeDays:90}});ElMessage.success(`已清理 ${result.deleted} 条日志`);load()}
function show(row:any){current.value=row;detail.value=true}function fmt(value:any,key:string){if(value==null||value==="")return "-";if(key.endsWith("_time")||key==="created_at")return new Date(value).toLocaleString("zh-CN",{hour12:false});return value}
watch(kind,()=>{page.value=1;keyword.value="";load()});onMounted(load);
</script>

<template>
  <div class="logs-page"><el-card shadow="never" class="data-card">
    <div class="table-toolbar"><el-input v-model="keyword" clearable :prefix-icon="Search" placeholder="输入账号、IP、模块、内容搜索" class="table-search" @keyup.enter="page=1;load()"/><div><el-button type="primary" :icon="Search" @click="page=1;load()">查询</el-button><el-button :icon="Refresh" @click="keyword='';page=1;load()">重置</el-button><el-button type="danger" plain :icon="Delete" @click="clean">清理历史日志</el-button></div></div>
    <el-table v-loading="loading" :data="records" stripe><el-table-column type="index" label="#" width="55"/><el-table-column v-for="column in columns" :key="column[0]" :prop="column[0] as string" :label="column[1] as string" :min-width="column[2] as number" show-overflow-tooltip><template #default="{row}"><el-tag v-if="column[0]==='status'" :type="row.status===true||row.status==='SUCCESS'?'success':'danger'" effect="light">{{row.status===true?'成功':row.status===false?'失败':row.status==='SUCCESS'?'成功':'失败'}}</el-tag><span v-else>{{fmt(row[column[0] as string],column[0] as string)}}</span></template></el-table-column><el-table-column label="操作" width="150" fixed="right"><template #default="{row}"><el-button link type="primary" :icon="View" @click="show(row)">详情</el-button><el-button link type="danger" :icon="Delete" @click="remove(row)">删除</el-button></template></el-table-column></el-table>
    <div class="table-footer"><span>共 {{total}} 条日志</span><el-pagination v-model:current-page="page" v-model:page-size="size" background layout="total,prev,pager,next" :total="total" @current-change="load"/></div>
  </el-card><el-drawer v-model="detail" :title="`${title}详情`" size="min(520px, 92vw)"><el-descriptions :column="1" border><el-descriptions-item v-for="column in columns" :key="column[0]" :label="column[1]"><pre v-if="String(column[0]).includes('content')">{{fmt(current[column[0] as string],column[0] as string)}}</pre><span v-else>{{fmt(current[column[0] as string],column[0] as string)}}</span></el-descriptions-item><el-descriptions-item v-if="current.error_message" label="错误信息">{{current.error_message}}</el-descriptions-item></el-descriptions></el-drawer></div>
</template>
<style scoped>pre{margin:0;white-space:pre-wrap;word-break:break-word;font:inherit;line-height:1.7}.logs-page :deep(.el-drawer__body){padding:14px}.logs-page :deep(.el-descriptions__label){width:110px}</style>
