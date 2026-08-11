<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { ChatDotRound, Delete, Edit, Menu, Plus, Promotion, Search, Setting, VideoPause } from "@element-plus/icons-vue";
import { marked } from "marked";
import DOMPurify from "dompurify";
import http from "../api";

const input=ref(""),loading=ref(false),temperature=ref(.7),model=ref(""),box=ref<any>(),keyword=ref("");
const conversations=ref<any[]>([]),currentId=ref<number>(),messages=ref<any[]>([]),historyOpen=ref(false);
const knowledgeBases=ref<any[]>([]),knowledgeBaseIds=ref<number[]>([]);
let controller:AbortController|undefined;
const currentConversation=computed(()=>conversations.value.find(item=>Number(item.id)===Number(currentId.value)));

function markdown(value:string){return DOMPurify.sanitize(marked.parse(value||"",{gfm:true,breaks:true})as string,{USE_PROFILES:{html:true}})}
function formatTime(value:string){if(!value)return "";const date=new Date(value),today=new Date();return date.toDateString()===today.toDateString()?date.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",hour12:false}):date.toLocaleDateString("zh-CN",{month:"numeric",day:"numeric"})}
function groupedSources(sources:any[]){const groups=new Map<string,any>();for(const source of sources||[]){const key=String(source.documentId||source.documentName||source.fileId);const group=groups.get(key)||{documentName:source.documentName||"知识库文档",pages:[],items:[]};if(source.pageNumber&&!group.pages.includes(Number(source.pageNumber)))group.pages.push(Number(source.pageNumber));group.items.push(source);groups.set(key,group)}return [...groups.values()].map(group=>({...group,pages:group.pages.sort((a:number,b:number)=>a-b)}))}
async function loadConversations(){conversations.value=await http.get("/ai/conversations",{params:{keyword:keyword.value}})as any[]}
async function loadKnowledgeBases(){knowledgeBases.value=await http.get("/knowledge/bases")as any[]}
async function selectConversation(item:any){if(loading.value)stop();currentId.value=Number(item.id);messages.value=await http.get(`/ai/conversations/${item.id}/messages`)as any[];historyOpen.value=false;await scrollBottom()}
function newConversation(){if(loading.value)stop();currentId.value=undefined;messages.value=[];input.value="";historyOpen.value=false}
async function rename(item:any){const result=await ElMessageBox.prompt("请输入会话名称","重命名会话",{inputValue:item.title,inputPattern:/\S+/,inputErrorMessage:"会话名称不能为空"});await http.put(`/ai/conversations/${item.id}`,{title:result.value});await loadConversations()}
async function removeConversation(item:any){await ElMessageBox.confirm(`确定删除会话“${item.title}”及全部消息吗？`,"删除会话",{type:"warning"});await http.delete(`/ai/conversations/${item.id}`);if(Number(currentId.value)===Number(item.id))newConversation();await loadConversations();ElMessage.success("会话已删除")}
async function ensureConversation(){if(currentId.value)return currentId.value;const result:any=await http.post("/ai/conversations",{title:"新会话"});currentId.value=Number(result.id);return currentId.value}
function scrollBottom(){return nextTick(()=>box.value?.setScrollTop(999999))}

async function send(){
  const question=input.value.trim();if(!question||loading.value)return;const conversationId=await ensureConversation();
  const userMessage={role:"user",content:question,status:"SUCCESS",created_at:new Date().toISOString()};messages.value.push(userMessage);input.value="";
  const requestMessages=messages.value.filter(message=>message.role!=="system"&&message.status!=="FAILED").map(({role,content})=>({role,content}));
  messages.value.push({role:"assistant",content:"",status:"STREAMING",created_at:new Date().toISOString()});
  // 必须始终修改数组中的 Vue 响应式代理；修改 push 前的原始对象不会触发逐块重绘。
  const answer:any=messages.value[messages.value.length-1];loading.value=true;controller=new AbortController();await scrollBottom();
  try{
    const response=await fetch("/api/ai/chat/stream",{method:"POST",signal:controller.signal,headers:{Authorization:`Bearer ${localStorage.getItem("fis_token")}`,"Content-Type":"application/json",Accept:"text/event-stream"},body:JSON.stringify({messages:requestMessages,model:model.value||null,temperature:temperature.value,conversationId,knowledgeBaseIds:knowledgeBaseIds.value})});
    if(!response.ok){let message="模型请求失败";try{message=(await response.json()).message||message}catch{}throw new Error(message)}
    if(!response.body)throw new Error("浏览器不支持流式响应");const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="",streamError="";
    const consume=(block:string)=>{let event="message",data="";for(const line of block.split(/\r?\n/)){if(line.startsWith("event:"))event=line.slice(6).trim();if(line.startsWith("data:"))data+=line.slice(5).trim()}if(!data)return;let payload:any={};try{payload=JSON.parse(data)}catch{return}if(event==="delta"){answer.content+=payload.content||"";scrollBottom()}else if(event==="sources"){answer.sources=payload||[]}else if(event==="done"){answer.status="SUCCESS";answer.model=payload.model;answer.total_tokens=payload.usage?.total_tokens;answer.meta=`${payload.model||"模型"} · ${payload.usage?.total_tokens||0} Tokens`}else if(event==="error")streamError=payload.message||"模型流式响应失败"};
    while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});const blocks=buffer.split(/\r?\n\r?\n/);buffer=blocks.pop()||"";blocks.forEach(consume);if(done){if(buffer.trim())consume(buffer);break}if(streamError)throw new Error(streamError)}if(streamError)throw new Error(streamError);if(!answer.content)throw new Error("模型没有返回内容");
  }catch(error:any){if(error?.name==="AbortError"){answer.status="FAILED";answer.meta="已停止生成";if(!answer.content)messages.value.pop()}else{answer.status="FAILED";answer.error_message=error.message;answer.content=answer.content||`请求失败：${error.message}`;ElMessage.error(error.message)}}finally{loading.value=false;controller=undefined;await loadConversations();await scrollBottom()}
}
function stop(){controller?.abort();loading.value=false}
onMounted(()=>{loadConversations();loadKnowledgeBases()});
</script>

<template>
  <div class="chat-page"><div :class="['model-chat-layout',{historyOpen}]">
    <el-card shadow="never" class="ai-history-panel"><template #header><div class="history-head"><b>对话记录</b><el-button type="primary" :icon="Plus" size="small" @click="newConversation">新会话</el-button></div></template><div class="history-search"><el-input v-model="keyword" clearable :prefix-icon="Search" placeholder="搜索历史会话" @input="loadConversations"/></div><el-scrollbar class="history-scroll"><button :class="['history-item',{active:!currentId}]" @click="newConversation"><span class="history-icon"><el-icon><ChatDotRound/></el-icon></span><div><b>开始新对话</b><p>向模型发起一个新问题</p></div></button><button v-for="item in conversations" :key="item.id" :class="['history-item',{active:Number(currentId)===Number(item.id)}]" @click="selectConversation(item)"><span class="history-icon"><el-icon><ChatDotRound/></el-icon></span><div><b>{{item.title}}</b><p>{{item.last_content||'暂无消息'}}</p><time>{{formatTime(item.updated_at)}} · {{item.message_count}} 条消息</time></div><span class="history-actions"><el-button text :icon="Edit" @click.stop="rename(item)"/><el-button text type="danger" :icon="Delete" @click.stop="removeConversation(item)"/></span></button><el-empty v-if="keyword&&!conversations.length" description="没有匹配的会话" :image-size="60"/></el-scrollbar></el-card>

    <el-card shadow="never" class="conversation"><template #header><div class="conversation-head"><div class="assistant-id"><div class="assistant-logo"><el-icon><ChatDotRound/></el-icon></div><div><b>{{currentConversation?.title||'企业智能助手'}}</b><span><i></i> 流式模型服务在线</span></div></div><div class="conversation-actions"><el-button class="mobile-history" text :icon="Menu" @click="historyOpen=!historyOpen"/><el-tag type="success" effect="plain" round>Markdown</el-tag><el-button :icon="Plus" @click="newConversation">新建会话</el-button></div></div></template>
      <el-scrollbar ref="box" class="message-scroll"><div class="message-list"><div v-if="!messages.length" class="ai-empty-welcome"><div><el-icon><ChatDotRound/></el-icon></div><h3>有什么可以帮你？</h3><p>支持 Markdown、代码块、表格，并实时流式生成回答</p></div><div v-for="(message,index) in messages" :key="message.id||index" :class="['chat-message',message.role,{error:message.status==='FAILED'}]"><el-avatar :size="34">{{message.role==='user'?'管':'AI'}}</el-avatar><div :class="['bubble',{typing:message.role==='assistant'&&!message.content&&loading&&index===messages.length-1}]"><template v-if="message.role==='assistant'&&!message.content&&loading&&index===messages.length-1"><i></i><i></i><i></i></template><div v-else-if="message.role==='assistant'" class="markdown-body" v-html="markdown(message.content)"/><p v-else>{{message.content}}</p><div v-if="message.role==='assistant'&&message.sources?.length" class="citation-list"><div class="citation-title">参考来源</div><details v-for="group in groupedSources(message.sources)" :key="group.documentName"><summary>第 {{group.pages.join('、')}} 页<span> · {{group.documentName}}</span></summary><div v-for="item in group.items" :key="item.chunkId"><p>第 {{item.pageNumber||'—'}} 页：{{item.content}}</p></div></details></div><span v-if="message.meta">{{message.meta}}</span><i v-if="message.content&&loading&&index===messages.length-1" class="stream-cursor"></i></div></div></div></el-scrollbar>
      <div class="knowledge-mount"><span>挂载知识库</span><el-select v-model="knowledgeBaseIds" multiple collapse-tags collapse-tags-tooltip clearable filterable placeholder="选择后，回答将严格引用知识库" :disabled="loading"><el-option v-for="base in knowledgeBases" :key="base.id" :label="base.name" :value="Number(base.id)"/></el-select><small v-if="knowledgeBaseIds.length">已挂载 {{knowledgeBaseIds.length}} 个知识库，将启用混合检索与引用</small></div><div class="chat-input"><el-input v-model="input" type="textarea" :autosize="{minRows:2,maxRows:6}" resize="none" placeholder="输入问题，Enter 发送，Shift + Enter 换行" @keydown.enter.exact.prevent="send"/><div><span>内容支持 Markdown，模型生成结果请核实后使用</span><el-button v-if="loading" type="danger" plain :icon="VideoPause" @click="stop">停止</el-button><el-button v-else type="primary" :icon="Promotion" :disabled="!input.trim()" @click="send">发送</el-button></div></div>
    </el-card>

    <el-card shadow="never" class="parameter-panel"><template #header><b><el-icon><Setting/></el-icon> 推理参数</b></template><el-form label-position="top"><el-form-item label="临时指定模型"><el-input v-model="model" placeholder="留空使用后台默认模型"/></el-form-item><el-form-item><template #label><div class="slider-label"><span>Temperature</span><b>{{temperature}}</b></div></template><el-slider v-model="temperature" :min="0" :max="2" :step=".1"/></el-form-item></el-form><el-divider/><div class="parameter-tip"><b>流式 Markdown</b><p>回答会逐字显示，支持标题、列表、引用、代码块、链接和表格。</p></div><router-link to="/ai/settings"><el-button plain class="config-link">前往模型设置</el-button></router-link></el-card>
  </div></div>
</template>
