<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { Download, Document, RefreshRight, ZoomIn, ZoomOut } from "@element-plus/icons-vue";

const props=defineProps<{
  modelValue:boolean;
  file:any;
  sourceUrl:string;
  officePdfUrl?:string;
}>();
const emit=defineEmits<{(event:"update:modelValue",value:boolean):void}>();
const visible=computed({get:()=>props.modelValue,set:value=>emit("update:modelValue",value)});
const loading=ref(false),error=ref(""),kind=ref("unsupported"),blobUrl=ref(""),html=ref(""),textContent=ref(""),zoom=ref(100);
const officeExtensions=new Set(["doc","docx","xls","xlsx","xlsm","ppt","pptx"]);
const imageExtensions=new Set(["png","jpg","jpeg","gif","webp","bmp"]);
const textExtensions=new Set(["txt","log","json","xml","yaml","yml","csv","ini","properties","sql","java","js","ts","vue","css","html"]);
const name=computed(()=>props.file?.original_name||props.file?.file_name||props.file?.name||"未命名文件");
const extension=computed(()=>name.value.includes(".")?name.value.split(".").pop()!.toLowerCase():"");
const sizeText=computed(()=>formatBytes(Number(props.file?.size_bytes||props.file?.size||0)));
const typeLabel=computed(()=>officeExtensions.has(extension.value)?"Office 文档":extension.value==="pdf"?"PDF 文档":["md","markdown"].includes(extension.value)?"Markdown":imageExtensions.has(extension.value)?"图片":props.file?.content_type||"文件");

function tokenHeaders():Record<string,string>{const token=localStorage.getItem("fis_token");return token?{Authorization:`Bearer ${token}`}:{ };}
async function request(url:string){const response=await fetch(url,{headers:tokenHeaders()});if(!response.ok){let message="文件读取失败";try{const data=await response.json();message=data.message||message}catch{}throw new Error(message)}return response;}
function makeUrl(blob:Blob){clearUrl();blobUrl.value=URL.createObjectURL(blob);return blobUrl.value;}
function clearUrl(){if(blobUrl.value){URL.revokeObjectURL(blobUrl.value);blobUrl.value=""}}
function formatBytes(value:number){if(!value)return "";if(value<1024)return `${value} B`;if(value<1048576)return `${(value/1024).toFixed(1)} KB`;if(value<1073741824)return `${(value/1048576).toFixed(1)} MB`;return `${(value/1073741824).toFixed(2)} GB`}

async function load(){
  if(!visible.value||!props.file)return;loading.value=true;error.value="";html.value="";textContent.value="";kind.value="unsupported";zoom.value=100;clearUrl();
  try{
    const ext=extension.value;
    if(officeExtensions.has(ext)){
      try{const response=await request(props.officePdfUrl||`${props.sourceUrl.replace(/\/preview(?:-pdf)?$/,"")}/preview-pdf`);makeUrl(await response.blob());kind.value="pdf";return}
      catch(officeError){
        if(ext!=="docx")throw officeError;
        const response=await request(props.sourceUrl),buffer=await response.arrayBuffer();
        const mammoth=await import("mammoth");const result=await mammoth.convertToHtml({arrayBuffer:buffer});
        const DOMPurify=(await import("dompurify")).default;html.value=DOMPurify.sanitize(result.value,{USE_PROFILES:{html:true}});kind.value="document";return;
      }
    }
    const response=await request(props.sourceUrl),blob=await response.blob();
    if(imageExtensions.has(ext)||blob.type.startsWith("image/")){makeUrl(blob);kind.value="image";return}
    if(ext==="pdf"||blob.type==="application/pdf"){makeUrl(blob);kind.value="pdf";return}
    if(blob.type.startsWith("video/")||["mp4","webm","mov"].includes(ext)){makeUrl(blob);kind.value="video";return}
    if(blob.type.startsWith("audio/")||["mp3","wav","ogg","m4a"].includes(ext)){makeUrl(blob);kind.value="audio";return}
    if(["md","markdown"].includes(ext)){
      const source=await blob.text(),{marked}=await import("marked"),DOMPurify=(await import("dompurify")).default;
      html.value=DOMPurify.sanitize(await marked.parse(source,{gfm:true,breaks:true}),{USE_PROFILES:{html:true}});kind.value="markdown";return;
    }
    if(textExtensions.has(ext)||blob.type.startsWith("text/")){textContent.value=await blob.text();kind.value="text";return}
    error.value="该格式暂不支持在线解析，可下载后使用本地应用打开";
  }catch(e:any){error.value=e?.message||"文件预览失败，请下载后查看"}
  finally{loading.value=false;await nextTick()}
}
async function download(){try{const response=await request(props.sourceUrl),url=URL.createObjectURL(await response.blob()),link=document.createElement("a");link.href=url;link.download=name.value;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e:any){ElMessage.error(e?.message||"文件下载失败")}}
watch(()=>[props.modelValue,props.file?.id,props.sourceUrl],load,{immediate:true});
onBeforeUnmount(clearUrl);
</script>

<template>
  <el-dialog v-model="visible" class="universal-preview-dialog" width="92%" top="4vh" destroy-on-close append-to-body @closed="clearUrl">
    <template #header><div class="preview-dialog-header"><span class="preview-file-icon"><el-icon><Document/></el-icon></span><div><b>{{name}}</b><span>{{typeLabel}}<i v-if="sizeText">·</i>{{sizeText}}</span></div></div></template>
    <div class="preview-toolbar"><span>在线预览</span><div><template v-if="kind==='image'"><el-button text :icon="ZoomOut" :disabled="zoom<=25" @click="zoom-=25"/><em>{{zoom}}%</em><el-button text :icon="ZoomIn" :disabled="zoom>=300" @click="zoom+=25"/><el-button text :icon="RefreshRight" @click="zoom=100">适应窗口</el-button></template><el-button type="primary" plain :icon="Download" @click="download">下载原文件</el-button></div></div>
    <div v-loading="loading" class="preview-stage">
      <div v-if="error" class="preview-error"><el-icon><Document/></el-icon><h3>暂时无法预览</h3><p>{{error}}</p><el-button type="primary" :icon="Download" @click="download">下载文件</el-button></div>
      <iframe v-else-if="kind==='pdf'&&blobUrl" :src="blobUrl" title="PDF 文件预览" class="preview-pdf"/>
      <div v-else-if="kind==='image'&&blobUrl" class="preview-image-scroll"><img :src="blobUrl" :alt="name" :style="{width:`${zoom}%`}"/></div>
      <article v-else-if="kind==='markdown'||kind==='document'" :class="['preview-document',{'is-markdown':kind==='markdown'}]" v-html="html"/>
      <pre v-else-if="kind==='text'" class="preview-text">{{textContent}}</pre>
      <div v-else-if="kind==='video'&&blobUrl" class="preview-media"><video :src="blobUrl" controls/></div>
      <div v-else-if="kind==='audio'&&blobUrl" class="preview-media"><audio :src="blobUrl" controls/></div>
    </div>
  </el-dialog>
</template>
