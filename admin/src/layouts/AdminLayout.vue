<script setup>
import AppHeader from '@/components/AppHeader.vue'
import AppSidebar from '@/components/AppSidebar.vue'
</script>

<template>
  <div class="admin-layout">
    <AppSidebar />
    <div class="admin-layout__main">
      <AppHeader />
      <main class="admin-layout__content">
        <router-view />
      </main>
    </div>
  </div>
</template>

<style scoped>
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

@media (max-width: 900px) {
  .admin-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .admin-layout__main { gap: 12px; }
}
</style>
