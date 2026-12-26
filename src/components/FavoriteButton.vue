<script setup>
import { computed } from 'vue'
import { useCollectionStore } from '@/stores/collection'
import IconSvg from './IconSvg.vue'
const props = defineProps({ product: { type: Object, required: true } })
const store = useCollectionStore()
const selected = computed(() => store.favorites.includes(props.product.id))
</script>

<template>
  <button type="button" class="favorite" :aria-label="'收藏' + product.title" :aria-pressed="selected"
    :title="selected ? '移出收藏' : '加入收藏'" :disabled="store.busy" @click="store.toggle(product.id)">
    <IconSvg name="heart" :size="21" :stroke="1.8" />
  </button>
</template>

<style scoped>
.favorite {
  position: absolute; top: 10px; right: 10px; display: grid; place-items: center;
  width: 36px; height: 36px; background: #fffffff2; color: var(--color-text);
  box-shadow: 0 2px 12px #37231a0a; border-radius: 50%; transition: color .18s, transform .18s;
}
.favorite:hover, .favorite[aria-pressed=true] { color: #e84435; }
.favorite[aria-pressed=true] svg { fill: currentColor; }
.favorite:active { transform: scale(.9); }
</style>
