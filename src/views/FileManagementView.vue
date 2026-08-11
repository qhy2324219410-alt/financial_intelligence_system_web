<script setup lang="ts">
import { onMounted, ref } from "vue";
import axios from "axios";
import { ElMessage, ElMessageBox } from "element-plus";
import { Delete, Download, Files, Refresh, Search, Upload, View } from "@element-plus/icons-vue";
import http from "../api";
import UniversalFilePreview from "../components/UniversalFilePreview.vue";

const rows=ref<any[]>([]),keyword=ref(""),loading=ref(false),uploading=ref(false);
const previewVisible=ref(false),previewFile=ref<any>();
const accepted=".md,.markdown,.txt,.pdf,.png,.jpg,.jpeg,.gif,.webp,.bmp,.doc,.docx,.xls,.xlsx,.xlsm,.ppt,.pptx,.csv,.json,.xml,.yaml,.yml,.mp3,.wav,.ogg,.mp4,.webm,.mov";
function bytes(value:number){if(value<1024)return `${value} B`;if(value<1048576)return `${(value/1024).toFixed(1)} KB`;if(value<1073741824)return `${(value/1048576).toFixed(1)} MB`;return `${(value/1073741824).toFixed(2)} GB`}
function preview(row:any){previewFile.value=row;previewVisible.value=true}
async function load(){loading.value=true;try{rows.value=await http.get("/files",{params:{keyword:keyword.value}})as any[]}finally{loading.value=false}}
async function upload(option:any){
  uploading.value=true;
  try{const data=new FormData();data.append("file",option.file);const saved:any=await http.post("/files",data);ElMessage.success("文件上传成功，正在打开预览");option.onSuccess(saved);await load();const row=rows.value.find(item=>Number(item.id)===Number(saved.id));if(row)preview(row)}
  catch(error){option.onError(error)}finally{uploading.value=false}
}
async function download(row:any){const response=await axios.get(`/api/files/${row.id}/download`,{responseType:"blob",headers:{Authorization:`Bearer ${localStorage.getItem("fis_token")}`}});const url=URL.createObjectURL(response.data),link=document.createElement("a");link.href=url;link.download=row.original_name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function remove(row:any){await ElMessageBox.confirm(`确定删除文件“${row.original_name}”吗？`,"删除确认",{type:"warning"});await http.delete(`/files/${row.id}`);ElMessage.success("删除成功");load()}
onMounted(load);
</script>

<template>
  <div class="file-page">
    <el-card shadow="never" class="data-card">
      <div class="table-toolbar"><el-input v-model="keyword" class="table-search" clearable :prefix-icon="Search" placeholder="搜索文件名称" @keyup.enter="load"/><div><el-button type="primary" :icon="Search" @click="load">查询</el-button><el-button :icon="Refresh" @click="keyword='';load()">重置</el-button><el-upload class="toolbar-upload" :show-file-list="false" :http-request="upload" :accept="accepted"><el-button type="primary" :icon="Upload" :loading="uploading">上传文件</el-button></el-upload></div></div>
      <el-table v-loading="loading" :data="rows" stripe @row-dblclick="preview">
        <el-table-column label="文件" min-width="280"><template #default="{row}"><div class="file-name file-preview-link" title="点击预览" @click="preview(row)"><span><el-icon><Files/></el-icon></span><div><b>{{row.original_name}}</b><small>{{row.content_type||'未知类型'}}</small></div></div></template></el-table-column>
        <el-table-column label="存储方式" width="120"><template #default="{row}"><el-tag :type="row.storage_type==='MINIO'?'warning':'primary'" effect="light">{{row.storage_type==='MINIO'?'MinIO / S3':'本地存储'}}</el-tag></template></el-table-column>
        <el-table-column prop="uploader_name" label="上传人" width="120"/>
        <el-table-column label="文件大小" width="120"><template #default="{row}">{{bytes(row.size_bytes)}}</template></el-table-column>
        <el-table-column prop="created_at" label="上传时间" width="190"><template #default="{row}">{{new Date(row.created_at).toLocaleString('zh-CN',{hour12:false})}}</template></el-table-column>
        <el-table-column label="操作" width="210" fixed="right"><template #default="{row}"><el-button link type="primary" :icon="View" @click="preview(row)">预览</el-button><el-button link type="primary" :icon="Download" @click="download(row)">下载</el-button><el-button link type="danger" :icon="Delete" @click="remove(row)">删除</el-button></template></el-table-column>
      </el-table>
      <el-empty v-if="!loading&&!rows.length" description="暂无文件，点击右上角上传"/>
    </el-card>
    <UniversalFilePreview v-model="previewVisible" :file="previewFile" :source-url="previewFile?`/api/files/${previewFile.id}/preview`:''" :office-pdf-url="previewFile?`/api/files/${previewFile.id}/preview-pdf`:''"/>
  </div>
</template>
