<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  src: String,
  kind: { type: String, default: 'member' },
  alt: { type: String, default: '' }
})
// Keep existing accounts intact while rendering old demo photos locally.
const legacy = new Map([
  ['https://i.pravatar.cc/160?img=47', 'member'],
  ['https://images.unsplash.com/photo-1543852786-1cf6624b9987?auto=format&fit=crop&w=240&q=70', 'cat'],
  ['https://images.unsplash.com/photo-1592194996308-7b43878e84a6?auto=format&fit=crop&w=240&q=70', 'blue']
])
const failed = ref(false)
watch(() => props.src, () => { failed.value = false })
const image = computed(() => {
  const demo = legacy.get(props.src)
  if (props.src && !failed.value && !demo) return props.src
  const kind = demo || (['cat', 'dog'].includes(props.kind) ? props.kind : 'member')
  return '/images/avatars/' + kind + '.svg'
})
</script>

<template>
  <img :src="image" :alt="alt" @error="failed = true" />
</template>
