<script setup>
import AppHeader from '@/components/AppHeader.vue'
import AppSidebar from '@/components/AppSidebar.vue'
</script>

<template>
  <div class="admin-layout">
    <a class="skip" href="#admin-content" @click.prevent="$refs.content.focus()">跳到正文</a>
    <AppSidebar />
    <div class="admin-layout__main">
      <AppHeader />
      <main id="admin-content" ref="content" tabindex="-1" class="admin-layout__content" :class="{ overview: $route.name === 'dashboard' }">
        <router-view />
      </main>
    </div>
  </div>
</template>

<style scoped>
.skip { position: fixed; inset: 8px auto auto 8px; transform: translateY(-160%); z-index: 100; padding: 12px; color: #184c3f; background: white; }
.skip:focus { transform: none; }
.admin-layout__content:focus { outline-offset: 2px; }

.admin-layout {
  min-height: 100vh;
  max-width: 1600px;
  margin: auto;
  align-items: start;
  display: grid;
  grid-template-columns: 218px minmax(0, 1fr);
  gap: 24px;
  padding: clamp(12px, 2vw, 24px);
}

.admin-layout__main {
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  display: grid;
  gap: 20px;
}

.admin-layout__content {
  min-width: 0;
  padding: clamp(16px, 2.5vw, 32px);
  border-radius: 28px;
  background: #fff;
  box-shadow: 0 14px 42px rgba(61, 42, 26, 0.06);
}

.admin-layout__content.overview { background: transparent; padding: 0; box-shadow: none; }

@media (max-width: 900px) {
  .admin-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .admin-layout__main { gap: 12px; }
}
</style>
