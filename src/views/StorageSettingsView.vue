<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { Check, Coin, Connection, FolderOpened, Setting } from "@element-plus/icons-vue";
import http from "../api";
const loading=ref(false),testing=ref(false),form=reactive<any>({storageType:"LOCAL",localPath:"data/uploads",minioEndpoint:"",minioAccessKey:"",minioSecretKey:"",minioBucket:"",minioRegion:""});
async function load(){Object.assign(form,await http.get("/storage/settings"));form.minioSecretKey=form.hasMinioSecret?"********":""}
async function save(){loading.value=true;try{await http.put("/storage/settings",form);ElMessage.success("存储设置已保存")}finally{loading.value=false}}
async function test(){testing.value=true;try{await save();const result:any=await http.post("/storage/settings/test");ElMessage.success(result.type==="LOCAL"?`本地目录可写：${result.path}`:`MinIO 连接成功：${result.bucket}`)}finally{testing.value=false}}
onMounted(load);
</script>

<template>
  <div class="storage-page"><div class="storage-layout"><el-card shadow="never" class="storage-main"><template #header><div class="setting-title"><span><el-icon><Setting/></el-icon>存储方式</span><el-tag effect="plain">当前：{{form.storageType==='LOCAL'?'本地存储':'MinIO / S3'}}</el-tag></div></template>
    <div class="storage-types"><div :class="['storage-choice',{active:form.storageType==='LOCAL'}]" @click="form.storageType='LOCAL'"><div class="choice-icon local"><el-icon><FolderOpened/></el-icon></div><div><b>本地文件存储</b><span>文件保存在后端项目目录，适合单机部署与开发环境</span></div><el-radio v-model="form.storageType" value="LOCAL"/></div><div :class="['storage-choice',{active:form.storageType==='MINIO'}]" @click="form.storageType='MINIO'"><div class="choice-icon minio"><el-icon><Coin/></el-icon></div><div><b>MinIO 对象存储</b><span>使用 S3 兼容对象存储，适合生产集群和海量文件</span></div><el-radio v-model="form.storageType" value="MINIO"/></div></div><el-divider/>
    <el-form label-position="top" class="storage-form"><template v-if="form.storageType==='LOCAL'"><el-form-item label="本地存储目录"><el-input v-model="form.localPath" :prefix-icon="FolderOpened" placeholder="data/uploads"/><div class="form-hint">相对路径将基于后端项目根目录解析，目录不存在时自动创建。</div></el-form-item></template><template v-else><div class="form-grid"><el-form-item label="服务地址"><el-input v-model="form.minioEndpoint" placeholder="http://127.0.0.1:9000"/></el-form-item><el-form-item label="Bucket"><el-input v-model="form.minioBucket" placeholder="financial-files"/></el-form-item><el-form-item label="Access Key"><el-input v-model="form.minioAccessKey"/></el-form-item><el-form-item label="Secret Key"><el-input v-model="form.minioSecretKey" type="password" show-password/></el-form-item><el-form-item label="Region（可选）"><el-input v-model="form.minioRegion" placeholder="us-east-1"/></el-form-item></div></template></el-form>
    <div class="setting-footer"><span><el-icon><Connection/></el-icon>保存后新上传文件将使用当前存储方式</span><div><el-button type="primary" :icon="Check" :loading="loading" @click="save">保存设置</el-button><el-button :loading="testing" @click="test">保存并测试连接</el-button></div></div>
  </el-card><el-card shadow="never" class="storage-guide"><template #header><b>配置说明</b></template><div class="guide-item"><i>01</i><div><b>安全保存</b><p>MinIO Secret Key 使用 AES-GCM 加密后写入数据库，接口不会返回明文。</p></div></div><div class="guide-item"><i>02</i><div><b>兼容 S3</b><p>MinIO 模式通过标准 S3 对象接口读写，可用于私有云文件服务。</p></div></div><div class="guide-item"><i>03</i><div><b>平滑切换</b><p>每个文件记录自身存储类型，切换策略不会修改已有文件位置。</p></div></div></el-card></div></div>
</template>
