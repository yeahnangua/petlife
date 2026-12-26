<script setup>
import { catalogImage } from '../../../src/lib/catalogImage'
defineProps({ item: { type: Object, required: true }, note: String })
</script>

<template>
  <div class="identity">
    <img loading="lazy" decoding="async" :src="catalogImage(item.cover_url)" width="52" height="52" alt="" />
    <div>
      <strong>{{ item.title }}</strong>
      <small>{{ item.id }}<template v-if="note"> · {{ note }}</template></small>
    </div>
  </div>
</template>

<style scoped>
.identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
.identity img { border-radius: 12px; object-fit: cover; background: #f1f4ec; flex: none; }
.identity small { display: block; color: #556b60; font-variant-numeric: tabular-nums; font-weight: 500; }
</style>
