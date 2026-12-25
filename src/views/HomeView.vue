<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import ProductCard from '@/components/ProductCard.vue'
import ServiceCard from '@/components/ServiceCard.vue'
import ChipSwitch from '@/components/ChipSwitch.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import IconSvg from '@/components/IconSvg.vue'
import { useGsapMotion } from '@/composables/useGsapMotion'
import { quickEntries } from '@/content/catalog'
import { useCatalogStore } from '@/stores/catalog'
import { useProfileStore } from '@/stores/profile'

const router = useRouter()
const catalog = useCatalogStore()
const profile = useProfileStore()
const motionRoot = ref(null)
const petOptions = [
  { value: 'cat', label: '猫咪' },
  { value: 'dog', label: '狗狗' }
]
const pet = computed({
  get: () => profile.activePetType,
  set: (value) => profile.setPetType(value)
})
const slide = ref(0)
const banners = [
  { image: 'friends', label: '日常好物', title: '把好日子，', accent: '分给毛孩子', action: '逛逛好物', to: '/products' },
  { image: 'spa', label: '到店洗护', title: '洗个泡泡浴，', accent: '蓬松回家', action: '预约洗护', to: '/service' }
]
const banner = computed(() => banners[slide.value])
const featured = computed(() => [...catalog.homeProducts]
  .sort((a, b) => Number(a.stockStatus === 'soldOut') - Number(b.stockStatus === 'soldOut') || (b.sold || 0) - (a.sold || 0))
  .slice(0, 4))
const pick = computed(() => !catalog.loading.home && catalog.homeProducts.find(p => p.stockStatus !== 'soldOut'))
let touchStart
function swipe(event) {
  if (!touchStart) return
  const end = event.changedTouches[0]
  const dx = end.clientX - touchStart.clientX
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(end.clientY - touchStart.clientY)) slide.value = 1 - slide.value
  touchStart = null
}

function browse(path, category) {
  router.push({ path, query: { pet: pet.value, category } })
}

watch(pet, value => catalog.fetchHomeData(value), { immediate: true })

useGsapMotion(motionRoot, ({ gsap, ScrollTrigger }) => {
  gsap.from('.home__quick-icon', { y: 8, duration: 0.33, stagger: 0.025, ease: 'power2.out', clearProps: 'transform' })
  // Keep primary products and navigation usable even while the rest loads.
  const revealItems = gsap.utils.toArray('.home__more')
  gsap.set(revealItems, { y: 14 })
  ScrollTrigger.batch(revealItems, {
    start: 'top 96%',
    once: true,
    onEnter: items => gsap.to(items, { y: 0, duration: 0.38, clearProps: 'transform', ease: 'power2.out' })
  })
})
</script>

<template>
  <div ref="motionRoot" class="home page-pad">
    <section
      class="campaign" :class="{ 'campaign--spa': slide }" aria-label="本期精选"
      @touchstart.passive="touchStart = $event.touches[0]" @touchend.passive="swipe"
      @keydown.left.prevent="slide = 1 - slide" @keydown.right.prevent="slide = 1 - slide"
    >
      <picture :key="banner.image">
        <source media="(max-width: 720px)" :srcset="`/images/studio/${banner.image}-sm.webp`" />
        <img class="campaign__photo" :src="`/images/studio/${banner.image}.webp`" alt="" fetchpriority="high" width="1920" height="640" />
      </picture>
      <svg aria-hidden="true" viewBox="0 0 90 76" class="campaign__doodle" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round">
        <path d="M10 35 17 9M32 47 58 17M44 68 80 56"/>
      </svg>
      <div class="campaign__text" :key="slide" aria-live="polite">
        <p><span></span> PETLIFE <i></i> {{ banner.label }}</p>
        <h1>{{ banner.title }}<br /><strong>{{ banner.accent }}
          <svg aria-hidden="true" viewBox="0 0 210 16" preserveAspectRatio="none">
            <path d="M4 11Q104 -3 204 7M28 14Q110 3 190 12" stroke="currentColor" stroke-width="5" stroke-linecap="round" fill="none" />
          </svg>
        </strong></h1>
        <button type="button" @click="browse(banner.to, slide ? 'bath' : undefined)" >
          {{ banner.action }}
          <svg width="21" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M3 12h17m-7-7 7 7-7 7" /></svg>
        </button>
      </div>
      <div class="campaign__switch" role="group" aria-label="切换推荐">
        <button
          v-for="(item, index) in banners" :key="item.image" type="button"
          :aria-pressed="index === slide" :aria-label="item.label" @click="slide = index"
        ><span /></button>
      </div>
    </section>

    <nav class="home__quick" aria-label="快捷入口">
      <button v-for="entry in quickEntries" :key="entry.id" type="button" class="home__quick-item"
        @click="entry.to ? router.push(entry.to) : browse(entry.path || '/products', entry.id)">
        <span class="home__quick-icon" :data-tone="entry.tone"><IconSvg :name="entry.icon" :size="25" :stroke="1.85" /></span>
        {{ entry.label }}
      </button>
    </nav>

    <section class="home__section" aria-labelledby="trending">
      <header>
        <h2 id="trending">热卖商品</h2>
        <ChipSwitch v-model="pet" :options="petOptions" />
        <button type="button" class="more" @click="browse('/products')">查看全部 <IconSvg name="arrow-right" :size="15" /></button>
      </header>
      <div v-if="catalog.loading.home" class="product-grid" aria-label="正在加载商品" aria-busy="true">
        <SkeletonBlock v-for="n in 4" :key="n" variant="card" />
      </div>
      <EmptyState v-else-if="catalog.error.home" title="暂时无法加载商品" :description="catalog.error.home" action-label="重新加载" @action="catalog.fetchHomeData(pet)" />
      <div v-else-if="featured.length" class="product-grid">
        <ProductCard v-for="item in featured" :key="item.id" :product="item" />
      </div>
      <EmptyState v-else title="暂时没有适合的商品" action-label="浏览全部商品" @action="router.push('/products')" />
    </section>

    <section class="home__more assist" aria-label="购物助手">
      <button type="button" data-test="home-ai-consult" @click="router.push('/ai-consult')">
        <span class="assist__icon"><IconSvg name="chat" :size="25" /></span>
        <span><b>AI 售前咨询</b><small>不知道怎么选？说说它的喜好</small></span>
        <IconSvg name="arrow-right" :size="18" />
      </button>
      <button v-if="pick" type="button" class="home__ai-pick" @click="router.push('/product/' + pick.id)">
        <img :src="pick.cover" width="62" height="62" alt="" loading="lazy" />
        <span><small>{{ pet === 'cat' ? '猫咪' : '狗狗' }}今日精选</small><b>{{ pick.title }}</b></span>
        <IconSvg name="arrow-right" :size="18" />
      </button>
    </section>

    <section class="home__section home__more" v-if="catalog.homeServices.length && !catalog.loading.home">
      <header>
        <h2>到店服务</h2>
        <button type="button" class="more" @click="browse('/service')">全部服务 <IconSvg name="arrow-right" :size="15" /></button>
      </header>
      <div class="service-grid">
        <ServiceCard v-for="item in catalog.homeServices" :key="item.id" :service="item" />
      </div>
    </section>

    <footer>
      <span class="wordmark"><img src="/favicon.svg" width="26" height="26" alt="" />PetLife</span>
      <router-link to="/pets">宠物档案</router-link>
      <router-link to="/member">会员权益</router-link>
      <router-link to="/orders">我的订单</router-link>
    </footer>
  </div>
</template>

<style scoped>
.home { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(20px, 2.4vw, 34px); }
.campaign {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: clamp(20px, 2.3vw, 32px);
  background: #fed478;
  color: #173e30;
  aspect-ratio: 3.28;
  display: flex;
  align-items: center;
  padding-inline: 6.4%;
  touch-action: pan-y pinch-zoom;
  container-type: inline-size;
}
.campaign--spa { background: #98e3c9; }
.campaign picture, .campaign__photo { position: absolute; inset: 0; width: 100%; height: 100%; }
.campaign picture { z-index: -1; }
.campaign__photo { object-fit: cover; object-position: 62% 45%; }
.campaign__doodle { position: absolute; width: 5%; top: 12%; right: 10.2%; color: #fffcef; transform: rotate(8deg); }
.campaign__text { animation: fade-up .32s var(--ease-out) both; }
.campaign__text p, .campaign__text button, .campaign__switch, .home__section header, .more, footer {
  display: flex; align-items: center;
}
.campaign__text p { font-size: clamp(11px, 1.15cqw, 14px); font-weight: 750; letter-spacing: .12em; gap: 9px; margin-bottom: 1.2cqw; }
.campaign__text p span { width: 26px; height: 2px; background: currentColor; }
.campaign__text p i { height: 4px; width: 4px; border-radius: 50%; background: currentColor; }
.campaign h1 { font-size: 5.2cqw; font-weight: 850; line-height: 1.18; letter-spacing: -.045em; }
.campaign h1 strong { position: relative; font-weight: inherit; }
.campaign h1 svg { position: absolute; left: 0; width: 100%; height: .3em; bottom: -.15em; color: #fff7dd; z-index: -1; }
.campaign__text button {
  background: #173e30; color: white; border-radius: 40px; font-size: clamp(14px, 1.5cqw, 17px);
  font-weight: 650; padding: 0 clamp(18px, 2.4cqw, 32px); min-height: clamp(40px, 4.5cqw, 50px);
  gap: 14px; margin-top: 3.1cqw; transition: background-color .2s;
}
.campaign__text button:hover { background: #286049; }
.campaign__switch { position: absolute; bottom: 4%; right: 3.5%; padding-inline: 6px; border-radius: 40px; background: #fff9; }
.campaign__switch button { display: grid; place-items: center; height: 30px; width: 24px; }
.campaign__switch button span { display: block; width: 7px; height: 7px; background: #19443252; border-radius: 20px; }
.campaign__switch [aria-pressed=true] span { width: 20px; background: #194432; }
.home__quick { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 10px 0; }
.home__quick-item {
  display: grid; justify-items: center; grid-template-rows: 46px 18px;
  min-height: 76px; align-content: center; align-items: center;
  gap: 9px; font-size: 13px; font-weight: 600;
}
.home__quick-icon, .assist__icon { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; background: #e1efe2; color: #275940; }
[data-tone=amber] { background: #ffebbb; color: #895214; }
[data-tone=coral] { background: #ffe1d1; color: #a83f26; }
[data-tone=sky] { background: #ddedf9; color: #2b5d88; }
[data-tone=clay] { background: #ede5ff; color: #715298; }
.home__quick-item svg { transition: transform .24s var(--ease-spring); }
.home__quick-item:hover svg { transform: scale(1.14) rotate(-9deg); }
.home__section header { gap: clamp(10px, 2vw, 26px); margin-bottom: clamp(14px, 1.7vw, 22px); }
.home__section h2 { font-size: clamp(20px, 2.1vw, 28px); font-weight: 800; letter-spacing: -.025em; }
.more { margin-left: auto; gap: 4px; color: var(--color-text-soft); font-size: 14px; min-height: 36px; }
.more:hover { color: var(--color-primary); }
.assist { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); gap: 16px; }
.assist button {
  display: flex; gap: 16px; align-items: center; padding: 18px 24px;
  background: #dfeee4; color: var(--color-primary-deep); text-align: left; border-radius: 20px;
}
.assist img { border-radius: 15px; object-fit: cover; }
.assist b, .assist small { display: block; }
.assist b { font-size: 18px; }
.assist small { font-size: 14px; margin-block: 2px; }
.assist__icon { background: white; flex: none; }
.assist button > svg { margin-left: auto; flex: none; }
.assist .home__ai-pick { background: #f8ecd4; color: #613e1f; }
footer { gap: clamp(12px, 2vw, 26px); padding: 24px 0; color: var(--color-text-soft); font-size: 13px; border-top: 1px solid var(--color-border); flex-wrap: wrap; }
footer .wordmark { font-size: 22px; margin-right: auto; }
@media (min-width: 880px) {
  .home__quick-icon { width: 60px; height: 60px; }
  .home__quick-item { grid-template-rows: 60px 22px; gap: 10px; font-size: 15px; }
  .home__quick-icon svg { width: 30px; height: 30px; }
}
@media (max-width: 860px) {
  .campaign { aspect-ratio: 2.7; }
  .campaign h1 { font-size: 6.3cqw; }
}
@media (max-width: 650px) {
  .campaign { aspect-ratio: 2.08; padding-inline: 5.5%; }
  .campaign h1 { font-size: 7.3cqw; }
  .campaign__text p { font-size: 10px; margin-bottom: 2.1cqw; gap: 5px; }
  .campaign__text p span { width: 13px; }
  .campaign__text button { font-size: 13px; min-height: 35px; padding: 0 14px; gap: 8px; margin-top: 4cqw; }
  .campaign__text button svg { width: 16px; }
  .campaign__doodle { right: 4%; top: 16%; }
  .home__quick { grid-template-columns: repeat(4, 1fr); }
  .home__section :deep(.chip-switch__chip) { padding-inline: 12px; }
  .more { font-size: 12px; gap: 0; }
  .assist { gap: 10px; }
  .assist button { padding: 14px; gap: 10px; }
  .assist b { font-size: 16px; }
  .assist small { font-size: 13px; }
  .assist img { width: 46px; height: 46px; }
  footer .wordmark { width: 100%; }
}
@media (max-width: 370px) {
  .home__section :deep(.chip-switch__chip) { padding-inline: 8px; }
  .home__section h2 { font-size: 18px; }
  .campaign__text p { display: none; }
}
</style>
