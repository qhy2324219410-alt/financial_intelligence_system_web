<template>
  <!-- 信息块容器：左侧为图标插槽（icon），右侧为标题插槽（heading）与默认插槽正文 -->
  <div class="item">
    <!-- 图标区域 -->
    <i>
      <slot name="icon"></slot>
    </i>
    <div class="details">
      <!-- 标题区域 -->
      <h3>
        <slot name="heading"></slot>
      </h3>
      <!-- 正文内容区域 -->
      <slot></slot>
    </div>
  </div>
</template>

<style scoped>
/* 基础布局：信息块为 flex 横向布局，顶部留出间距并作为定位参照 */
.item {
  margin-top: 2rem;
  display: flex;
  position: relative;
}

/* 右侧详情区域：占据剩余宽度并与图标保持 1rem 间距 */
.details {
  flex: 1;
  margin-left: 1rem;
}

/* 图标容器：内容水平垂直居中，尺寸 32x32，颜色跟随主题文本色 */
i {
  display: flex;
  place-items: center;
  place-content: center;
  width: 32px;
  height: 32px;

  color: var(--color-text);
}

/* 标题样式：字号 1.2rem、中等字重、底部间距与主题标题色 */
h3 {
  font-size: 1.2rem;
  font-weight: 500;
  margin-bottom: 0.4rem;
  color: var(--color-heading);
}

/* 宽屏（>=1024px）适配：切换为左侧时间线风格，图标绝对定位并用伪元素绘制上下连接线 */
@media (min-width: 1024px) {
  /* 宽屏下的信息块：取消顶部间距，左侧留白用于放置时间线图标 */
  .item {
    margin-top: 0;
    padding: 0.4rem 0 1rem calc(var(--section-gap) / 2);
  }

  /* 宽屏下的图标：绝对定位到左侧时间线位置，带边框、背景与圆角 */
  i {
    top: calc(50% - 25px);
    left: -26px;
    position: absolute;
    border: 1px solid var(--color-border);
    background: var(--color-background);
    border-radius: 8px;
    width: 50px;
    height: 50px;
  }

  /* 时间线连接线（上半段）：从图标上方向上延伸 */
  .item:before {
    content: " ";
    border-left: 1px solid var(--color-border);
    position: absolute;
    left: 0;
    bottom: calc(50% + 25px);
    height: calc(50% - 25px);
  }

  /* 时间线连接线（下半段）：从图标下方向下延伸 */
  .item:after {
    content: " ";
    border-left: 1px solid var(--color-border);
    position: absolute;
    left: 0;
    top: calc(50% + 25px);
    height: calc(50% - 25px);
  }

  /* 首个信息块隐藏上半段连接线，避免时间线向上溢出 */
  .item:first-of-type:before {
    display: none;
  }

  /* 最后一个信息块隐藏下半段连接线，避免时间线向下溢出 */
  .item:last-of-type:after {
    display: none;
  }
}
</style>
