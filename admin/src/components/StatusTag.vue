<script setup>
import { computed } from 'vue'
import { getDisplayStatusLabel } from '@/utils/enumLabels'

const props = defineProps({
  status: {
    type: String,
    default: ''
  },
  label: {
    type: String,
    default: ''
  }
})

const tone = computed(() => {
  if (props.status === 'completed' || props.status === 'active') {
    return 'is-success'
  }

  if (props.status === 'cancelled' || props.status === 'inactive') {
    return 'is-danger'
  }

  return 'is-pending'
})

const displayLabel = computed(() => getDisplayStatusLabel(props.status, props.label))
</script>

<template>
  <span class="status-tag" :class="tone">{{ displayLabel }}</span>
</template>

<style scoped>
.status-tag {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  gap: 6px;
  white-space: nowrap;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
}

.status-tag::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }

.status-tag.is-pending {
  background: #fff3da;
  color: #73471f;
}

.status-tag.is-success {
  background: #e5f4ec;
  color: #206047;
}

.status-tag.is-danger {
  background: #fcebe7;
  color: #803723;
}
</style>
