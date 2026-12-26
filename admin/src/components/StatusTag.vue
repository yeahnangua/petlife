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
  min-height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 13px;
}

.status-tag.is-pending {
  background: #efe3d3;
  color: #73471f;
}

.status-tag.is-success {
  background: #dcebd6;
  color: #31572e;
}

.status-tag.is-danger {
  background: #f1d9d2;
  color: #803723;
}
</style>
