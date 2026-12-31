<script setup>
import NetworkNotice from './shared/network/NetworkNotice.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import StoreHeader from '@/components/StoreHeader.vue'
import TopBar from '@/components/TopBar.vue'
import TabBar from '@/components/TabBar.vue'
import Toast from '@/components/Toast.vue'

const route = useRoute()

const hideShell = computed(() => Boolean(route.meta.hideShell))
const isTabRoute = computed(() => Boolean(route.meta.tab))
const pageTitle = computed(() => route.meta.title || 'PetLife')
const lockViewport = computed(() => Boolean(route.meta.lockViewport))
const shellBottomOffset = computed(() =>
  isTabRoute.value ? 'calc(var(--tabbar-height) + var(--safe-bottom))' : 'var(--safe-bottom)'
)
</script>

<template>
  <div class="app-stage">
    <a class="skip-link" href="#main-content" @click.prevent="$refs.content.focus()">跳到正文</a>
    <StoreHeader v-if="!hideShell && !lockViewport" />
    <div class="app" :class="{ 'app--viewport-locked': lockViewport, 'app--wide': route.meta.wide, 'app--bare': hideShell }" :style="{ '--shell-bottom-offset': shellBottomOffset }">
      <TopBar v-if="!hideShell && !isTabRoute" :title="pageTitle" />
      <main id="main-content" ref="content" tabindex="-1" class="app__viewport" :class="{ 'app__viewport--locked': lockViewport }">
        <router-view v-slot="{ Component }">
          <transition :name="route.meta.transition || 'fade-slide'" mode="out-in">
            <component :is="Component" :key="['order-confirm', 'booking-confirm'].includes(route.name) ? route.fullPath : route.path" />
          </transition>
        </router-view>
      </main>
      <TabBar v-if="!hideShell && isTabRoute" />
      <NetworkNotice />
      <Toast />
    </div>
  </div>
</template>

<style>
.app-stage {
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--color-bg);
}

.app {
  position: relative;
  width: 100%;
  max-width: 816px;
  min-height: 100vh;
  min-height: 100dvh;
  margin: 0 auto;
  background: var(--color-bg);
}

.app--viewport-locked {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
}

.app--wide, .app--bare { max-width: var(--store-max); }
.skip-link { position: fixed; left: 8px; top: 8px; transform: translateY(-160%); z-index: 100; background: white; padding: 12px; }
.skip-link:focus { transform: none; }
#main-content:focus { outline: 0; }
.app--bare .app__viewport { padding-bottom: 0; }
@media (min-width: 960px) {
  .app:not(.app--viewport-locked, .app--bare) { min-height: calc(100dvh - 78px); }
  .app:not(.app--viewport-locked, .app--bare) .app__viewport { min-height: calc(100dvh - 78px); }
  .app-stage { --tabbar-height: 0px; }
  .app .tab-bar { display: none; }
}

.app__viewport {
  min-height: calc(100dvh - var(--shell-bottom-offset, 0px));
  padding-bottom: calc(var(--shell-bottom-offset, 0px) + var(--space-6));
}

.app__viewport--locked {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  padding-bottom: 0;
}

@media (prefers-reduced-motion: no-preference) {
  .fade-slide-leave-active { transition: opacity 70ms ease-in; }
  .fade-slide-leave-to { opacity: .7; }
  .fade-slide-enter-active:not(.page-staged) { transition: opacity 150ms var(--ease-out); }
  .fade-slide-enter-from:not(.page-staged) { opacity: .65; }
}
</style>
