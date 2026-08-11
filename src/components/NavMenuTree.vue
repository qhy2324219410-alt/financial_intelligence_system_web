<script setup lang="ts">
import{Grid,User,Avatar,Menu,OfficeBuilding,ChatDotRound,Collection,Setting,Folder,Document}from'@element-plus/icons-vue'
defineOptions({name:'NavMenuTree'});defineProps<{items:any[]}>();const icons:any={dashboard:Grid,users:User,shield:Avatar,menu:Menu,building:OfficeBuilding,message:ChatDotRound,database:Collection,settings:Setting};const iconOf=(name:string,type:string)=>icons[name]||(type==='DIRECTORY'?Folder:Document)
</script>
<template><template v-for="item in items" :key="item.id"><el-sub-menu v-if="item.children?.length" :index="`menu-${item.id}`"><template #title><el-icon><component :is="iconOf(item.icon,item.type)"/></el-icon><span>{{item.name}}</span></template><NavMenuTree :items="item.children"/></el-sub-menu><el-menu-item v-else-if="item.type!=='BUTTON'&&item.path" :index="item.path"><el-icon><component :is="iconOf(item.icon,item.type)"/></el-icon><template #title>{{item.name}}</template></el-menu-item></template></template>
