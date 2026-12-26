<script setup>
import { computed } from 'vue'
import { catalogImage } from '../../../src/lib/catalogImage'
import UploadImageField from './UploadImageField.vue'

defineProps({ kind: { type: String, required: true } })
const cover = defineModel('cover', { type: String, required: true })
const images = defineModel('images', { type: Array, required: true })

// Older catalogs often include the cover again as the first photo.
const secondary = computed({
  get() {
    const seen = new Set([catalogImage(cover.value)])
    return images.value.filter(url => {
      const key = catalogImage(url)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  },
  set(urls) { images.value = urls }
})
function replace(url) {
  const rest = secondary.value.filter(item => catalogImage(item) !== catalogImage(url))
  cover.value = url
  images.value = rest
}
function promote(index) {
  const next = secondary.value.slice()
  const selected = next[index]
  if (!selected) return
  if (cover.value) next[index] = cover.value
  else next.splice(index, 1)
  cover.value = selected
  images.value = next
}
</script>

<template>
  <div class="dialog-card__full photos">
    <UploadImageField :model-value="cover" :label="kind + '封面'" @update:model-value="replace" />
    <p>封面显示在列表和详情首图。图集按下方顺序展示，设为封面会与原封面互换。</p>
    <UploadImageField v-model="secondary" :label="kind + '图集'" multiple @promote="promote" />
  </div>
</template>

<style scoped>
.photos { min-width: 0; display: grid; gap: 12px; }
.photos p { margin: 0; color: #655448; font-size: 13px; line-height: 1.6; }
</style>
