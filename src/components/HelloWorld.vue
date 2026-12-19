<script setup lang="ts">
/**
 * HelloWorld 示例组件（Vue 脚手架示例）
 * 接收 msg 属性，展示问候语标题以及“已成功使用 Vite + Vue 3 创建项目”的说明
 */
// 声明组件属性：msg 为要展示的问候文本
defineProps<{
  msg: string;
}>();
</script>

<template>
  <!-- 问候区域：大标题显示 msg，下方为 Vite + Vue 3 的说明文字与链接 -->
  <div class="greetings">
    <h1 class="green">{{ msg }}</h1>
    <h3>
      You’ve successfully created a project with
      <a href="https://vite.dev/" target="_blank" rel="noopener">Vite</a> +
      <a href="https://vuejs.org/" target="_blank" rel="noopener">Vue 3</a>.
    </h3>
  </div>
</template>

<style scoped>
/* 大标题样式：中等字重、2.6rem 字号，向上微调 10px */
h1 {
  font-weight: 500;
  font-size: 2.6rem;
  position: relative;
  top: -10px;
}

/* 小标题样式：1.2rem 字号 */
h3 {
  font-size: 1.2rem;
}

/* 默认（窄屏）：标题文字居中显示 */
.greetings h1,
.greetings h3 {
  text-align: center;
}

/* 宽屏（>=1024px）：标题文字改为左对齐 */
@media (min-width: 1024px) {
  .greetings h1,
  .greetings h3 {
    text-align: left;
  }
}
</style>
