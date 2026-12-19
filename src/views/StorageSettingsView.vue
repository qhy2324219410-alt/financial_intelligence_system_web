<script setup lang="ts">
/**
 * 存储设置页面
 * 页面用途：配置系统文件存储方式（本地文件存储或 MinIO / S3 对象存储）。
 * 核心功能：加载并保存存储配置、测试存储连接是否可用（本地目录可写 / MinIO 可连接）。
 * 主要交互：选择存储类型后展示对应配置项；保存后新上传文件才采用新存储方式。
 */
// 依赖导入：Vue 生命周期与响应式工具
import { onMounted, reactive, ref } from "vue";
// 依赖导入：Element Plus 消息提示
import { ElMessage } from "element-plus";
// 依赖导入：Element Plus 图标（对勾、硬币、连接、文件夹、设置）
import {
  Check,
  Coin,
  Connection,
  FolderOpened,
  Setting,
} from "@element-plus/icons-vue";
// 依赖导入：统一封装的 HTTP 请求实例
import http from "../api";
// 保存与测试按钮的加载中状态
const loading = ref(false),
  testing = ref(false),
  // 存储配置表单：类型（LOCAL/MINIO）及本地路径、MinIO 连接参数
  form = reactive<any>({
    storageType: "LOCAL",
    localPath: "data/uploads",
    minioEndpoint: "",
    minioAccessKey: "",
    minioSecretKey: "",
    minioBucket: "",
    minioRegion: "",
  });
/**
 * 加载后端当前的存储配置并回填表单
 * 副作用：若后端已保存过 MinIO 密钥，则用占位掩码填充 Secret Key 输入框（不回显明文）。
 */
async function load() {
  // 请求存储设置接口并合并到表单对象
  Object.assign(form, await http.get("/storage/settings"));
  // 已存在密钥时显示掩码，避免接口回传明文
  form.minioSecretKey = form.hasMinioSecret ? "********" : "";
}
/**
 * 保存存储设置到后端
 * 副作用：更新保存按钮加载状态，成功时提示用户。
 */
async function save() {
  // 开启保存按钮加载状态
  loading.value = true;
  try {
    // 以 PUT 提交完整存储配置
    await http.put("/storage/settings", form);
    ElMessage.success("存储设置已保存");
  } finally {
    // 请求结束后关闭加载状态
    loading.value = false;
  }
}
/**
 * 保存当前配置并测试存储连接是否可用
 * 副作用：先保存表单，再调用后端测试接口；根据存储类型展示不同的成功提示。
 */
async function test() {
  // 开启测试按钮加载状态
  testing.value = true;
  try {
    // 先保存配置，确保测试的是最新填写内容
    await save();
    // 调用后端测试连接接口
    const result: any = await http.post("/storage/settings/test");
    // 根据存储类型展示测试结果（本地目录路径或 MinIO Bucket）
    ElMessage.success(
      result.type === "LOCAL"
        ? `本地目录可写：${result.path}`
        : `MinIO 连接成功：${result.bucket}`
    );
  } finally {
    // 请求结束后关闭测试按钮加载状态
    testing.value = false;
  }
}
// 生命周期：页面挂载后加载当前存储配置
onMounted(load);
</script>

<template>
  <!-- 存储设置页容器 -->
  <div class="storage-page">
    <!-- 两栏布局：左侧为存储配置主卡片，右侧为配置说明卡片 -->
    <div class="storage-layout">
      <!-- 存储配置主卡片：包含存储方式选择、动态配置表单与底部保存/测试按钮 -->
      <el-card shadow="never" class="storage-main"
        ><template #header
          ><div class="setting-title">
            <span
              ><el-icon><Setting /></el-icon>存储方式</span
            ><el-tag effect="plain"
              >当前：{{
                form.storageType === "LOCAL" ? "本地存储" : "MinIO / S3"
              }}</el-tag
            >
          </div></template
        >
        <!-- 存储方式选择区：两个可点击卡片，点击整卡切换存储类型 -->
        <div class="storage-types">
          <!-- 本地文件存储选项卡片：选中时高亮 -->
          <div
            :class="[
              'storage-choice',
              { active: form.storageType === 'LOCAL' },
            ]"
            @click="form.storageType = 'LOCAL'"
          >
            <div class="choice-icon local">
              <el-icon><FolderOpened /></el-icon>
            </div>
            <div>
              <b>本地文件存储</b
              ><span>文件保存在后端项目目录，适合单机部署与开发环境</span>
            </div>
            <el-radio v-model="form.storageType" value="LOCAL" />
          </div>
          <!-- MinIO 对象存储选项卡片：选中时高亮 -->
          <div
            :class="[
              'storage-choice',
              { active: form.storageType === 'MINIO' },
            ]"
            @click="form.storageType = 'MINIO'"
          >
            <div class="choice-icon minio">
              <el-icon><Coin /></el-icon>
            </div>
            <div>
              <b>MinIO 对象存储</b
              ><span>使用 S3 兼容对象存储，适合生产集群和海量文件</span>
            </div>
            <el-radio v-model="form.storageType" value="MINIO" />
          </div>
        </div>
        <!-- 分隔线：上方选择存储方式，下方填写对应配置 -->
        <el-divider />
        <!-- 动态配置表单：本地模式仅展示存储目录，MinIO 模式展示连接地址与密钥等参数 -->
        <el-form label-position="top" class="storage-form"
          ><template v-if="form.storageType === 'LOCAL'"
            ><el-form-item label="本地存储目录"
              ><el-input
                v-model="form.localPath"
                :prefix-icon="FolderOpened"
                placeholder="data/uploads"
              />
              <div class="form-hint">
                相对路径将基于后端项目根目录解析，目录不存在时自动创建。
              </div></el-form-item
            ></template
          ><template v-else
            ><div class="form-grid">
              <el-form-item label="服务地址"
                ><el-input
                  v-model="form.minioEndpoint"
                  placeholder="http://127.0.0.1:9000" /></el-form-item
              ><el-form-item label="Bucket"
                ><el-input
                  v-model="form.minioBucket"
                  placeholder="financial-files" /></el-form-item
              ><el-form-item label="Access Key"
                ><el-input v-model="form.minioAccessKey" /></el-form-item
              ><el-form-item label="Secret Key"
                ><el-input
                  v-model="form.minioSecretKey"
                  type="password"
                  show-password /></el-form-item
              ><el-form-item label="Region（可选）"
                ><el-input v-model="form.minioRegion" placeholder="us-east-1"
              /></el-form-item></div></template
        ></el-form>
        <!-- 卡片底部：左侧为生效说明，右侧为保存设置与保存并测试连接按钮 -->
        <div class="setting-footer">
          <span
            ><el-icon><Connection /></el-icon
            >保存后新上传文件将使用当前存储方式</span
          >
          <div>
            <!-- 操作按钮组：保存设置仅提交保存；保存并测试连接会先保存再测试连接 -->
            <el-button
              type="primary"
              :icon="Check"
              :loading="loading"
              @click="save"
              >保存设置</el-button
            ><el-button :loading="testing" @click="test"
              >保存并测试连接</el-button
            >
          </div>
        </div> </el-card
      ><el-card shadow="never" class="storage-guide"
        ><template #header><b>配置说明</b></template>
        <!-- 右侧配置说明卡片：依次介绍密钥加密保存、S3 兼容性与平滑切换策略 -->
        <div class="guide-item">
          <i>01</i>
          <div>
            <b>安全保存</b>
            <p>
              MinIO Secret Key 使用 AES-GCM 加密后写入数据库，接口不会返回明文。
            </p>
          </div>
        </div>
        <div class="guide-item">
          <i>02</i>
          <div>
            <b>兼容 S3</b>
            <p>MinIO 模式通过标准 S3 对象接口读写，可用于私有云文件服务。</p>
          </div>
        </div>
        <div class="guide-item">
          <i>03</i>
          <div>
            <b>平滑切换</b>
            <p>每个文件记录自身存储类型，切换策略不会修改已有文件位置。</p>
          </div>
        </div></el-card
      >
    </div>
  </div>
</template>
