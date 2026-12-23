<script setup lang="ts">
useHead({
  htmlAttrs: { lang: "zh-CN" },
  title: "写一副自己的春联",
  meta: [
    {
      name: "description",
      content: "写下心愿，生成一副新春对联。自由修改联文、选择书体与墨色，保存成图，送给惦记的人。",
    },
  ],
  link: [
    { rel: "icon", href: "/pattern/spring-seal.webp", type: "image/webp" },
    { rel: "preload", href: "/fonts/spring-kai-preview.woff2", as: "font", type: "font/woff2", crossorigin: "anonymous" },
    { rel: "preload", href: "/pattern/vermilion.webp", as: "image" },
    { rel: "preload", href: "/pattern/landscape.webp", as: "image" },
  ],
});
</script>

<template>
  <slot />
</template>
