<script setup>
import { computed, ref, watch } from 'vue'
import HomeAgenda from '@/components/HomeAgenda.vue'
import MemberActions from '@/components/MemberActions.vue'
import { shelves } from '@/lib/home'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import ProductCard from '@/components/ProductCard.vue'
import ServiceCard from '@/components/ServiceCard.vue'
import ChipSwitch from '@/components/ChipSwitch.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import IconSvg from '@/components/IconSvg.vue'
import { quickEntries } from '@/content/catalog'
import { useCatalogStore } from '@/stores/catalog'
import { useProfileStore } from '@/stores/profile'

const router = useRouter()
const route = useRoute()
const shelf = computed(() => shelves.find(item => item.id === route.query.shelf) || shelves[0])
function selectShelf(id) {
  router.replace({ path: '/', query: { ...route.query, shelf: id === 'popular' ? undefined : id } })
}
const catalog = useCatalogStore()
const profile = useProfileStore()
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
  { image: 'pals', label: '日常好物', title: '把好日子，', accent: '分给毛孩子', action: '逛逛好物', to: '/products' },
  { image: 'spa', label: '到店洗护', title: '洗个泡泡浴，', accent: '蓬松回家', action: '预约洗护', to: '/service', category: 'bath' },
  { image: 'outdoors', label: '出行装备', title: '一起出门，', accent: '去撒个欢', action: '挑选装备', to: '/products', category: 'travel' }
]
const banner = computed(() => banners[slide.value])
const featured = computed(() => [...catalog.homeProducts]
  .sort((a, b) => Number(a.stockStatus === 'soldOut') - Number(b.stockStatus === 'soldOut'))
  .slice(0, 4))
const pick = computed(() => {
  const available = catalog.homeProducts.filter(p => p.stockStatus !== 'soldOut' && p.stock !== 0)
  return available[4] || available[0]
})
function advance(delta) {
  slide.value = (slide.value + delta + banners.length) % banners.length
}

let touchStart
function swipe(event) {
  if (!touchStart) return
  const end = event.changedTouches[0]
  const dx = end.clientX - touchStart.clientX
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(end.clientY - touchStart.clientY)) advance(dx > 0 ? -1 : 1)
  touchStart = null
}

function browse(path, category) {
  router.push({ path, query: { pet: pet.value, category } })
}

watch([pet, shelf], ([value, next], [last]) => {
  if (route.path !== '/') return
  if (value !== last) catalog.fetchHomeData(value, next.filters)
  else catalog.fetchHomeProducts(value, next.filters)
}, { immediate: true })

</script>

<template>
  <div class="home page-staged page-pad" data-restore-list="home" :aria-busy="catalog.loading.home || catalog.loading.homeServices">
    <div class="welcome">
      <section
        class="campaign" :data-image="banner.image" aria-label="本期精选"
        @touchstart.passive="touchStart = $event.touches[0]" @touchend.passive="swipe"
        @keydown.left.prevent="advance(-1)" @keydown.right.prevent="advance(1)"
      >
        <picture :key="banner.image">
          <source media="(max-width: 720px)" :srcset="`/images/studio/${banner.image}-sm.webp`" />
          <img class="campaign__photo" :src="`/images/studio/${banner.image}.webp`" alt="" fetchpriority="high" width="1920" height="640" />
        </picture>
        <svg aria-hidden="true" viewBox="0 0 90 76" class="campaign__doodle" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round">
          <path d="M10 35 17 9M32 47 58 17M44 68 80 56"/>
        </svg>
        <svg class="campaign__heart" viewBox="0 0 76 66" fill="none" aria-hidden="true">
          <path d="M36 58C20 52 1 33 7 19C13 5 28 11 34 26C39 10 51 1 62 9C77 20 55 48 36 58Z" stroke="currentColor" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
        </svg>
        <div class="campaign__text" :key="slide" aria-live="polite">
          <p><IconSvg name="paw" :size="17" :stroke="2.2" /> PETLIFE <i></i> {{ banner.label }}</p>
          <h1>{{ banner.title }}<br /><strong>{{ banner.accent }}
            <svg aria-hidden="true" viewBox="0 0 210 16" preserveAspectRatio="none">
              <path d="M4 11Q104 -3 204 7M28 14Q110 3 190 12" stroke="currentColor" stroke-width="5" stroke-linecap="round" fill="none" />
            </svg>
          </strong></h1>
          <button type="button" @click="browse(banner.to, banner.category)" >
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
        <div class="campaign__arrows">
          <button type="button" aria-label="上一张推荐" @click="advance(-1)"><IconSvg name="back" :size="18" /></button>
          <button type="button" aria-label="下一张推荐" @click="advance(1)"><IconSvg name="arrow-right" :size="18" /></button>
        </div>
      </section>
      <HomeAgenda />
    </div>

    <MemberActions />
    <nav class="home__quick" aria-label="快捷入口">
      <button v-for="(entry, index) in quickEntries" :key="entry.id" type="button" class="home__quick-item"
        @click="entry.to ? router.push(entry.to) : browse(entry.path || '/products', entry.id)">
        <span class="home__quick-icon" aria-hidden="true" :style="{ '--col': index % 4, '--row': Math.floor(index / 4) }" />
        {{ entry.label }}
      </button>
    </nav>

    <section class="home__section" aria-labelledby="trending">
      <header class="products-head">
        <h2 id="trending">{{ shelf.id === 'popular' ? '热卖商品' : '精选商品' }}<svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true">
          <path d="M2 12 5 3M8 15 16 7M10 20 19 17" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/>
        </svg></h2>
        <ChipSwitch v-model="pet" :options="petOptions" />
        <div class="shelves" role="group" aria-label="选购偏好">
          <button v-for="option in shelves" :key="option.id" type="button" :aria-pressed="shelf.id === option.id"
            @click="selectShelf(option.id)">{{ option.name }}</button>
        </div>
        <button type="button" class="more" @click="router.push({ path: '/products', query: { pet, ...shelf.filters } })">查看全部 <IconSvg name="arrow-right" :size="15" /></button>
      </header>
      <div v-if="catalog.loading.home" class="product-grid" aria-label="正在加载商品" aria-busy="true">
        <SkeletonBlock v-for="n in 4" :key="n" variant="card" />
      </div>
      <EmptyState v-else-if="catalog.error.home" title="暂时无法加载商品" :description="catalog.error.home" action-label="重新加载" @action="catalog.fetchHomeProducts(pet, shelf.filters)" />
      <div v-else-if="featured.length" class="product-grid">
        <ProductCard v-for="item in featured" :key="item.id" :product="item" />
      </div>
      <EmptyState v-else-if="shelf.id === 'drops'" icon="price" title="最近 7 天暂无有货的降价商品"
        description="可在商品详情页设置目标价，降价时收到站内提醒。" action-label="去挑选商品" @action="browse('/products')" />
      <EmptyState v-else title="暂时没有适合的商品" action-label="浏览全部商品" @action="router.push('/products')" />
    </section>

    <section class="home__more assist" aria-label="购物助手">
      <button type="button" data-test="home-ai-consult" @click="router.push('/ai-consult')">
        <span class="assist__icon"><IconSvg name="chat" :size="25" /></span>
        <span><b>AI 售前咨询</b><small>不知道怎么选？说说它的喜好</small></span>
        <IconSvg name="arrow-right" :size="18" />
      </button>
      <button type="button" class="assist__time" @click="router.push('/openings')">
        <span class="assist__icon"><IconSvg name="calendar" :size="25" /></span>
        <span><b>按时间找门店</b><small>看看未来 7 天还有哪些空位</small></span>
        <IconSvg name="arrow-right" :size="18" />
      </button>
      <button v-if="pick" type="button" class="home__ai-pick" @click="router.push('/product/' + pick.id)">
        <img :src="pick.cover" width="62" height="62" alt="" loading="lazy" />
        <span><small>{{ pet === 'cat' ? '猫咪' : '狗狗' }}好物推荐</small><b>{{ pick.title }}</b></span>
        <IconSvg name="arrow-right" :size="18" />
      </button>
    </section>

    <section class="home__section home__more" v-if="catalog.homeServices.length || catalog.loading.homeServices || catalog.error.homeServices"
      :aria-busy="catalog.loading.homeServices">
      <header>
        <h2>到店服务</h2>
        <button type="button" class="more" @click="browse('/service')">全部服务 <IconSvg name="arrow-right" :size="15" /></button>
      </header>
      <div v-if="catalog.loading.homeServices" class="service-grid" aria-label="正在加载服务">
        <SkeletonBlock v-for="n in 4" :key="n" />
      </div>
      <EmptyState v-else-if="catalog.error.homeServices" title="暂时无法加载服务" :description="catalog.error.homeServices"
        action-label="重新加载服务" @action="catalog.fetchHomeServices(pet)" />
      <div v-else class="service-grid">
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
.home { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(18px, 2.3vw, 32px); }
.welcome { display: grid; grid-template-columns: minmax(0, 1fr) 26%; gap: clamp(14px, 1.6vw, 24px); }
.shelves { display: flex; gap: 6px; flex-wrap: wrap; margin: -4px 0 18px; }
.shelves button { background: var(--color-surface-warm); color: var(--color-text-soft); font-weight: 600;
  font-size: 14px; min-height: 38px; border-radius: 30px; padding: 0 18px; }
.shelves button[aria-pressed=true], .shelves button:hover { background: #ffe2cc; color: #883412; }
@media (min-width: 1000px) {
  .home .campaign { min-height: 264px; aspect-ratio: 2.98; width: 100%; }
  .home .campaign h1 { font-size: 6.1cqw; }
  .home .campaign__heart { left: 44%; top: 15%; }
  .home .campaign__text button { margin-top: 2.6cqw; }
  .home .home__quick { background: white; padding: 20px 0; border-radius: 24px; border: 1px solid #f1e9df; }
  .shelves { margin: 0 0 0 auto; }
  .products-head .more { margin-left: 0; }
}
@media (max-width: 999px) {
  .welcome { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .products-head { flex-wrap: wrap; }
  .shelves { order: 3; width: 100%; margin: 0; }
}
@media (max-width: 650px) {
  .shelves { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .shelves button { font-size: 12px; padding: 0 2px; min-height: 36px; }
  .home .home__ai-pick { display: none; }
}
.campaign {
  position: relative; isolation: isolate; overflow: hidden; display: flex; align-items: center;
  aspect-ratio: 3.15; padding-inline: 6.5%; container-type: inline-size;
  color: #33231b; background: #fddebb; border-radius: clamp(20px, 2.1vw, 30px);
  touch-action: pan-y pinch-zoom;
}
.campaign[data-image=spa] { background: #97e2c6; color: #12392f; }
.campaign[data-image=outdoors] { background: #acd9f8; color: #183047; }
.campaign picture, .campaign__photo { position: absolute; inset: 0; width: 100%; height: 100%; }
.campaign picture { z-index: -1; }
.campaign__photo { object-fit: cover; object-position: 52% 14%; }
.campaign__doodle, .campaign__heart { position: absolute; color: #fff; pointer-events: none; }
.campaign__doodle { width: 4.4%; right: 5.6%; top: 11%; transform: rotate(19deg); }
.campaign__heart { width: 5%; left: 43%; top: 20%; transform: rotate(-14deg); }
.campaign__text { isolation: isolate; }
.campaign__text p, .campaign__text button, .campaign__switch, .campaign__arrows, .home__section header, .more, footer {
  display: flex; align-items: center;
}
.campaign__text p { font-family: var(--font-display); font-size: clamp(12px, 1.3cqw, 16px); font-weight: 800; letter-spacing: .12em; gap: 10px; margin-bottom: 1.45cqw; }
.campaign__text p svg { transform: rotate(-18deg); }
.campaign__text p i { width: 4px; height: 4px; border-radius: 50%; background: currentColor; }
.campaign h1 { font-size: 5.28cqw; font-weight: 850; line-height: 1.2; letter-spacing: -.03em; }
.campaign h1 strong { position: relative; font-weight: inherit; }
.campaign h1 svg { position: absolute; left: 0; width: 100%; height: .29em; bottom: -.12em; color: var(--brand-orange); z-index: -1; }
.campaign[data-image=spa] h1 svg { color: #fff8a2; }
.campaign__text button {
  background: #30251f; color: white; border-radius: 40px; font-size: clamp(14px, 1.5cqw, 17px);
  font-weight: 650; padding: 0 clamp(18px, 2.5cqw, 34px); min-height: clamp(40px, 4.6cqw, 52px);
  gap: 16px; margin-top: 3.2cqw; transition: background-color .2s;
}
.campaign__text button svg { transition: transform .25s; }
.campaign__text button:hover svg { transform: translateX(4px); }
.campaign__text button:hover { background: #543828; }
.campaign__switch { position: absolute; bottom: 2%; left: 50%; transform: translateX(-50%); }
.campaign__switch button { height: 34px; display: grid; place-items: center; min-width: 24px; }
.campaign__switch span { width: 8px; height: 8px; background: #ffffffe6; border-radius: 12px; box-shadow: 0 0 0 1px #32272210; }
.campaign__switch [aria-pressed=true] span { width: 26px; background: #322722; }
.campaign__arrows { position: absolute; right: 2.3%; bottom: 6%; gap: 10px; }
.campaign__arrows button { display: grid; place-items: center; width: 40px; height: 40px; background: #fffd; border-radius: 50%; }
.campaign__arrows button:hover { background: white; box-shadow: var(--shadow-sm); }
.home__quick { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 10px 0; }
.home__quick-item {
  display: grid; justify-items: center; grid-template-rows: 46px 18px;
  min-height: 76px; align-content: center; align-items: center; gap: 7px; font-size: 13px; font-weight: 650;
}
.home__quick-icon {
  width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center;
  background: #ffede2; transition: transform var(--dur-base) var(--ease-out);
}
.home__quick-icon::before {
  content: ""; width: 89%; height: 89%;
  background: url('/images/studio/essentials.webp') calc(var(--col) * 100% / 3) calc(var(--row) * 100%) / 400% 200% no-repeat;
}
.home__quick-item:nth-child(2) span, .home__quick-item:nth-child(7) span { background: #fff1ca; }
.home__quick-item:nth-child(3) span { background: #f1e8ff; }
.home__quick-item:nth-child(4) span { background: #e4f3ff; }
.home__quick-item:nth-child(5) span { background: #fff0dd; }
.home__quick-item:nth-child(6) span { background: #ddf5e9; }
.home__quick-item:nth-child(8) span { background: #ffe6e3; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .home__quick-item:hover span { transform: translateY(-3px); }
}
#trending svg { color: var(--brand-orange); margin-left: 4px; vertical-align: top; }
.assist__icon { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; color: var(--color-primary); }
@media (prefers-reduced-motion: no-preference) {
  .campaign__text { animation: fade-up 260ms var(--ease-out); }
  .welcome .agenda { animation: fade-up var(--dur-base) var(--ease-out) 45ms backwards; }
  .home__quick { animation: fade-up var(--dur-base) var(--ease-out) 90ms backwards; }
  .home__section[aria-labelledby=trending] { animation: fade-up var(--dur-base) var(--ease-out) 135ms backwards; }
}
@media (min-width: 860px) {
  .home__quick-icon { width: clamp(64px, 5.6vw, 76px); height: clamp(64px, 5.6vw, 76px); }
  .home__quick-item { grid-template-rows: auto 23px; gap: 9px; font-size: 15px; }
}
@media (max-width: 860px) {
  .campaign { aspect-ratio: 2.58; }
  .campaign h1 { font-size: 6.4cqw; }
  .campaign__arrows { display: none; }
  .campaign__heart { left: 40%; }
}
@media (max-width: 650px) {
  .campaign { aspect-ratio: 2.07; padding-inline: 5.2%; }
  .campaign h1 { font-size: 7.3cqw; }
  .campaign__text p { font-size: 10px; margin-bottom: 2cqw; gap: 5px; }
  .campaign__text p svg { width: 13px; height: 13px; }
  .campaign__text button { font-size: 13px; min-height: 35px; padding: 0 15px; margin-top: 4.2cqw; gap: 6px; }
  .campaign__text button svg { width: 16px; }
  .campaign__photo { object-position: 57% 50%; }
  .campaign__doodle { display: none; }
  .campaign__switch { left: auto; right: 3%; transform: none; bottom: 0; }
  .campaign__switch span { width: 6px; height: 6px; box-shadow: 0 0 0 1px #fff9; }
  .campaign__switch [aria-pressed=true] span { width: 17px; }
  .home__quick { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .home__quick-item { grid-template-rows: 50px 20px; }
  .home__quick-icon { width: 50px; height: 50px; }
  #trending svg { width: 14px; height: 15px; }
}
@media (max-width: 370px) {
  .campaign__text p, #trending svg { display: none; }
}
.home__section header { gap: clamp(10px, 2vw, 26px); margin-bottom: clamp(14px, 1.7vw, 22px); }
.home__section h2 { font-size: clamp(20px, 2.1vw, 28px); font-weight: 800; letter-spacing: -.025em; }
.more { margin-left: auto; gap: 4px; color: var(--color-text-soft); font-size: 14px; min-height: 36px; }
.more:hover { color: var(--color-primary); }
.assist { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); gap: 16px; }
.assist button {
  display: flex; gap: 16px; align-items: center; padding: 18px 24px;
  background: #FFEADB; color: var(--color-primary-deep); text-align: left; border-radius: 20px;
}
.assist img { border-radius: 15px; object-fit: cover; }
.assist b, .assist small { display: block; }
.assist b { font-size: 18px; }
.assist small { font-size: 14px; margin-block: 2px; }
.assist__icon { background: white; flex: none; }
.assist button > svg { margin-left: auto; flex: none; }
.assist .assist__time { background: #deefe4; color: #1c503d; }
.assist__time .assist__icon { color: #245344; }
.assist .home__ai-pick { background: #F5ECDB; color: #613e1f; }
footer { gap: clamp(12px, 2vw, 26px); padding: 24px 0; color: var(--color-text-soft); font-size: 13px; border-top: 1px solid var(--color-border); flex-wrap: wrap; }
footer .wordmark { font-size: 22px; margin-right: auto; }
@media (max-width: 650px) {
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
  .home__section h2 { font-size: 17px; }
  .home__section header { gap: 6px; flex-wrap: wrap; }

}
</style>
