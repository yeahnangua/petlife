<script setup>
defineProps({ pages: { type: Object, required: true }, disabled: Boolean })
defineEmits(['change'])
</script>

<template>
  <nav aria-label="列表翻页">
    <button type="button" :disabled="disabled || pages.page <= 1" @click="$emit('change', pages.page - 1)">上一页</button>
    <span aria-live="polite">{{ pages.page }} / {{ pages.totalPages }}</span>
    <button type="button" :disabled="disabled || pages.page >= pages.totalPages" @click="$emit('change', pages.page + 1)">下一页</button>
  </nav>
</template>

<style scoped>
nav { display: flex; align-items: center; justify-content: space-between; gap: 4px; flex-wrap: wrap; }
button { min-height: 40px; background: white; border: 1px solid #dae1d8; padding: 6px 12px; border-radius: 12px; }
</style>
