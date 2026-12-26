<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import IconSvg from './IconSvg.vue'

const props = defineProps({
  item: { type: Object, required: true },
  label: { type: String, required: true }
})
const failed = ref(new Set())
const photos = computed(() => [...new Set([props.item.cover, ...(props.item.images || [])])]
  .filter(url => url && !failed.value.has(url)))
const index = ref(0)
const track = ref(null)
const viewer = ref(null)
const stage = ref(null)
const zoomed = ref(false)
const current = computed(() => photos.value[index.value])
const position = computed(() => (index.value + 1) + ' / ' + photos.value.length)

function align() {
  const el = track.value
  if (el) el.scrollLeft = el.clientWidth * index.value
}
function select(target) {
  const total = photos.value.length
  if (!total) return
  index.value = (target + total) % total
  zoomed.value = false
  align()
}
function scrolled() {
  if (!track.value || !photos.value.length) return
  const { scrollLeft, clientWidth } = track.value
  if (clientWidth && !viewer.value?.open) {
    index.value = Math.max(0, Math.min(photos.value.length - 1, Math.round(scrollLeft / clientWidth)))
  }
}
let touch
function startSwipe(event) {
  touch = event.touches.length === 1 && !zoomed.value ? event.touches[0] : null
}
function swipe(event) {
  if (!touch || zoomed.value || event.touches.length || photos.value.length < 2) return
  const end = event.changedTouches[0]
  const dx = end.clientX - touch.clientX
  const dy = end.clientY - touch.clientY
  touch = null
  if (Math.abs(dx) < 45 || Math.abs(dx) <= Math.abs(dy)) return
  event.preventDefault()
  select(index.value + (dx < 0 ? 1 : -1))
}

function open() {
  zoomed.value = false
  viewer.value.showModal()
}
function close() {
  if (viewer.value?.open) viewer.value.close()
  zoomed.value = false
}
async function zoom() {
  zoomed.value = !zoomed.value
  if (!zoomed.value) return
  await nextTick()
  const el = stage.value
  if (!el) return
  el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
  el.focus({ preventScroll: true })
}

function skip(url) {
  if (!url || failed.value.has(url)) return
  const previous = current.value
  failed.value.add(url)
  const retained = photos.value.indexOf(previous)
  index.value = retained >= 0 ? retained : Math.max(0, Math.min(index.value, photos.value.length - 1))
  zoomed.value = false
  if (!photos.value.length) close()
  nextTick(align)
}

watch(() => props.item.id, () => {
  close()
  failed.value.clear()
  index.value = 0
  nextTick(align)
})
onBeforeUnmount(close)
</script>

<template>
  <section class="gallery" :aria-label="label" @keydown.left.prevent="select(index - 1)" @keydown.right.prevent="select(index + 1)">
    <template v-if="current">
      <div ref="track" class="gallery__track hide-scroll" @scroll.passive="scrolled"
        :tabindex="photos.length > 1 ? 0 : undefined" role="group" aria-label="图片浏览"
        @keydown.enter.prevent="open" @keydown.space.prevent="open">
        <img v-for="(photo, i) in photos" :key="photo" :src="photo" :alt="item.title" :aria-hidden="i !== index"
          :loading="i ? 'lazy' : 'eager'" :fetchpriority="i ? 'auto' : 'high'" @click="open" @error="skip(photo)" />
      </div>
      <button type="button" class="gallery__open" :aria-label="photos.length > 1 ? '查看大图 ' + position : '查看大图'" aria-haspopup="dialog" @click="open">
        <IconSvg name="expand" :size="18" />
        <span v-if="photos.length > 1">{{ position }}</span>
      </button>
      <div v-if="photos.length > 1" class="gallery__arrows">
        <button type="button" aria-label="上一张" @click="select(index - 1)"><IconSvg name="back" /></button>
        <button type="button" aria-label="下一张" @click="select(index + 1)"><IconSvg name="arrow-right" /></button>
        <span class="sr-only" aria-live="polite">第 {{ index + 1 }} 张，共 {{ photos.length }} 张</span>
      </div>
    </template>
    <span v-else class="gallery__missing"><IconSvg name="image" /> 暂无图片</span>
    <slot />

    <dialog ref="viewer" class="viewer" :aria-label="item.title + '大图'" @cancel.prevent="close"
      @keydown.left.stop="!zoomed && select(index - 1)" @keydown.right.stop="!zoomed && select(index + 1)">
      <header>
        <strong>{{ item.title }}</strong>
        <button type="button" :aria-label="zoomed ? '还原图片' : '放大图片'" @click="zoom">
          <IconSvg :name="zoomed ? 'minus' : 'plus'" />
        </button>
        <button type="button" autofocus aria-label="关闭大图" @click="close"><IconSvg name="close" /></button>
      </header>
      <div ref="stage" class="viewer__stage" :class="{ enlarged: zoomed }" :tabindex="zoomed ? 0 : -1"
        role="region" aria-label="大图预览" @click="zoom"
        @touchstart.passive="startSwipe" @touchend="swipe" @touchcancel="touch = null">
        <img v-if="current" :src="current" :alt="item.title" loading="lazy" />
      </div>
      <footer v-if="photos.length > 1">
        <button type="button" aria-label="上一张" @click="select(index - 1)"><IconSvg name="back" /></button>
        <span aria-live="polite">{{ position }}</span>
        <button type="button" aria-label="下一张" @click="select(index + 1)"><IconSvg name="arrow-right" /></button>
      </footer>
    </dialog>
  </section>
</template>

<style scoped>
.gallery {
  position: relative; min-width: 0; aspect-ratio: 1 / .94;
  background: var(--color-surface-warm); font-variant-numeric: tabular-nums;
}
.gallery__track {
  position: absolute; inset: 0; display: flex; overflow: auto hidden;
  scroll-snap-type: x mandatory; overscroll-behavior-inline: contain;
}
.gallery__track:focus-visible { outline: 3px solid var(--color-primary-deep); outline-offset: -4px; }
.gallery__track img {
  flex: none; width: 100%; height: 100%; object-fit: cover;
  scroll-snap-align: start; scroll-snap-stop: always; cursor: zoom-in;
}
.gallery__open {
  position: absolute; right: 0; bottom: 0; display: flex; gap: 7px; align-items: center; justify-content: end;
  padding: 0 14px; height: 40px; width: fit-content; margin: 0 12px 36px 0;
  background: #241d19d9; color: white; border-radius: 24px; font-size: 13px; font-weight: 700;
}
.gallery__open::after { content: ''; position: absolute; inset: -2px; }
.gallery__arrows {
  display: flex; justify-content: space-between; position: absolute; inset: 50% 10px auto;
  transform: translateY(-50%); pointer-events: none;
}
.gallery__arrows button, .viewer button {
  display: grid; place-items: center; border-radius: 100%; width: 44px; height: 44px; flex: none;
  background: #fffffff0; color: #322722; box-shadow: 0 2px 14px #32272214; pointer-events: auto;
}
.gallery__missing { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 6px; }

:global(html:has(.viewer[open])) { overflow: hidden; }
.viewer {
  position: fixed; inset: 0; width: 100%; max-width: none; height: 100dvh; max-height: none;
  margin: 0; padding: max(10px, var(--safe-top)) 0 max(10px, var(--safe-bottom));
  background: #1d1b19; color: white; border: 0;
}
.viewer[open] { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 10px; }
.viewer header, .viewer footer {
  display: flex; justify-content: center; align-items: center; gap: 12px; padding: 0 14px; min-width: 0;
}
.viewer header strong { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.viewer button { background: #ffffff1c; color: white; }
.viewer button:hover { background: #ffffff36; }
.viewer :focus-visible, .gallery__open:focus-visible { outline: 3px solid #ffca92; outline-offset: -3px; }
.viewer footer span { min-width: 76px; text-align: center; }
.viewer__stage { touch-action: pan-y pinch-zoom; overflow: auto; overscroll-behavior: contain; cursor: zoom-in; }
.viewer__stage img { width: 100%; height: 100%; object-fit: contain; }
.viewer__stage.enlarged { touch-action: auto; cursor: zoom-out; }
.enlarged img { width: 200%; height: 200%; max-width: none; }
@media (min-width: 820px) {
  .gallery { aspect-ratio: 1; }
  .gallery__open { margin-bottom: 14px; }
}
</style>
