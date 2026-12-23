import tailwindcss from "@tailwindcss/vite";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2026-12-23",
  devtools: { enabled: true },
  css: ["~/assets/css/main.css"],
  vite: {
    plugins: [tailwindcss()],
  },
  modules: [
    "@pinia/nuxt",
    "pinia-plugin-persistedstate",
    "@nuxt/fonts",
    "@vueuse/nuxt",
    "@nuxtjs/seo",
    "@nuxt/image",
    "@nuxt/icon",
    "nuxt-gtag",
  ],
  site: {
    name: "春联小铺",
    defaultLocale: "zh-CN",
  },
  ogImage: false,
  gtag: {
    id: "G-0FNJ9942NH",
  },
});
