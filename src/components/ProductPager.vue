<script setup>
import IconSvg from './IconSvg.vue'

defineProps({ pagination: { type: Object, required: true } })
const emit = defineEmits(['change'])
</script>

<template>
  <nav
    v-if="pagination.totalPages > 1"
    class="plist__pager"
    aria-label="分页"
  >
    <button
      type="button"
      class="plist__pager-btn"
      :disabled="pagination.page <= 1"
      aria-label="上一页"
      @click="emit('change', pagination.page - 1)"
    >
      <IconSvg name="back" :size="16" :stroke="2.2" />
    </button>
    <span class="plist__pager-info">
      <strong class="font-display">{{ pagination.page }}</strong>
      / {{ pagination.totalPages }}
    </span>
    <button
      type="button"
      class="plist__pager-btn"
      :disabled="pagination.page >= pagination.totalPages"
      aria-label="下一页"
      @click="emit('change', pagination.page + 1)"
    >
      <IconSvg name="arrow-right" :size="16" :stroke="2.2" />
    </button>
  </nav>
</template>

<style scoped>
.plist__pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  padding: var(--space-2) 0;
}

.plist__pager-btn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: var(--shadow-xs);
  transition: transform var(--dur-fast) var(--ease-spring), opacity var(--dur-base) var(--ease-out);
}

.plist__pager-btn:active {
  transform: scale(0.9);
}

.plist__pager-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
  transform: none;
}

.plist__pager-info {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.plist__pager-info strong {
  color: var(--color-text);
  font-size: var(--text-lg);
}
</style>
