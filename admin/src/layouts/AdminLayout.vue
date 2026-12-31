<script setup>
import '@/styles/lists.css'
import '@/styles/operations.css'
import AppHeader from '@/components/AppHeader.vue'
import AppSidebar from '@/components/AppSidebar.vue'
</script>

<template>
  <div class="admin-layout">
    <a class="skip" href="#admin-content" @click.prevent="$refs.content.focus()">跳到正文</a>
    <AppSidebar />
    <div class="admin-layout__main">
      <AppHeader />
      <main id="admin-content" ref="content" tabindex="-1" class="admin-layout__content">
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
  min-height: 100dvh;
  display: grid;
  grid-template-columns: clamp(192px, 16vw, 232px) minmax(0, 1fr);
  align-items: start;
}
.admin-layout__main {
  width: 100%;
  min-width: 0;
  max-width: 1500px;
  margin-inline: auto;
  padding: 24px clamp(20px, 2.5vw, 40px) 40px;
}
.admin-layout__content { margin-top: var(--desk-gap); }
.admin-layout__content > :deep(:not(.dashboard, .operations-page, .schedule)) {
  padding: var(--desk-padding);
  background: white;
  border: var(--desk-border);
  border-radius: var(--desk-radius);
}
@media (max-width: 900px) {
  .admin-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
  .admin-layout__main { padding: 16px clamp(12px, 3vw, 24px) 28px; }
  .admin-layout__content { margin-top: 12px; }
}
</style>
