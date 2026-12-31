import { createScrollBehavior } from './scroll'
import RecoveryView from '@/shared/network/RecoveryView.vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { registerUnauthorizedHandler } from '@/api/mobileSession'
import { useAuthStore } from '@/stores/auth'

/**
 * 路由结构
 * 后续 Codex 可在 meta 上追加权限/埋点/过渡方向等字段。
 */
export const routes = [
  {
    path: '/reconnect',
    name: 'reconnect',
    component: RecoveryView,
    meta: { public: true, hideShell: true, title: '重新连接' }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: RecoveryView,
    meta: { public: true, hideShell: true, title: '页面不存在' }
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', public: true, hideShell: true }
  },
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/HomeView.vue'),
    meta: { browse: true, wide: true, tab: 'home', title: '首页' }
  },
  {
    path: '/category',
    name: 'category',
    component: () => import('@/views/CategoryView.vue'),
    meta: { browse: true, wide: true, tab: 'category', title: '分类' }
  },
  {
    path: '/search',
    name: 'search',
    component: () => import('@/views/SearchView.vue'),
    meta: { browse: true, wide: true, title: '拍照搜商品' }
  },
  {
    path: '/products',
    name: 'product-list',
    component: () => import('@/views/ProductListView.vue'),
    meta: { browse: true, wide: true, title: '商品列表' }
  },
  {
    path: '/product/:id',
    name: 'product-detail',
    component: () => import('@/views/ProductDetailView.vue'),
    meta: { browse: true, wide: true, title: '商品详情' }
  },
  {
    path: '/ai-consult',
    name: 'ai-consult',
    component: () => import('@/views/AiConsultView.vue'),
    meta: { title: 'AI客服', lockViewport: true }
  },
  {
    path: '/service',
    name: 'service',
    component: () => import('@/views/ServiceView.vue'),
    meta: { browse: true, wide: true, tab: 'service', title: '服务' }
  },
  {
    path: '/openings',
    name: 'openings',
    component: () => import('@/views/OpeningsView.vue'),
    meta: { browse: true, wide: true, title: '按时间找门店' }
  },
  {
    path: '/service/:id',
    name: 'service-detail',
    component: () => import('@/views/ServiceDetailView.vue'),
    meta: { browse: true, wide: true, title: '服务详情' }
  },
  {
    path: '/compare',
    name: 'compare',
    component: () => import('@/views/CompareView.vue'),
    meta: { browse: true, wide: true, title: '商品对比' }
  },
  {
    path: '/collection',
    name: 'collection',
    component: () => import('@/views/CollectionView.vue'),
    meta: { browse: true, wide: true, title: '收藏与足迹' }
  },
  {
    path: '/replenishment',
    name: 'replenishment',
    component: () => import('@/views/ReplenishmentView.vue'),
    meta: { title: '常购清单', wide: true }
  },
  {
    path: '/cart',
    name: 'cart',
    component: () => import('@/views/CartView.vue'),
    meta: { title: '购物车', wide: true }
  },
  {
    path: '/order/confirm',
    name: 'order-confirm',
    component: () => import('@/views/OrderConfirmView.vue'),
    meta: { title: '确认订单', wide: true }
  },
  {
    path: '/addresses',
    name: 'address-list',
    component: () => import('@/views/AddressListView.vue'),
    meta: { title: '地址管理' }
  },
  {
    path: '/addresses/new',
    name: 'address-new',
    component: () => import('@/views/AddressFormView.vue'),
    meta: { title: '新增地址' }
  },
  {
    path: '/addresses/:id/edit',
    name: 'address-edit',
    component: () => import('@/views/AddressFormView.vue'),
    meta: { title: '编辑地址' }
  },
  {
    path: '/booking/confirm',
    name: 'booking-confirm',
    component: () => import('@/views/BookingConfirmView.vue'),
    meta: { title: '预约确认' }
  },
  {
    path: '/bookings/:id',
    name: 'booking-detail',
    component: () => import('@/views/BookingDetailView.vue'),
    meta: { title: '预约详情' }
  },
  {
    path: '/waitlist',
    name: 'waitlist',
    component: () => import('@/views/WaitlistView.vue'),
    meta: { title: '我的候补' }
  },
  {
    path: '/orders',
    name: 'orders',
    component: () => import('@/views/OrderListView.vue'),
    meta: { tab: 'orders', title: '订单' }
  },
  {
    path: '/orders/:id',
    name: 'order-detail',
    component: () => import('@/views/OrderDetailView.vue'),
    meta: { title: '订单详情' }
  },
  {
    path: '/profile',
    name: 'profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { tab: 'profile', title: '我的', wide: true }
  },
  {
    path: '/profile/edit',
    name: 'profile-edit',
    component: () => import('@/views/ProfileEditView.vue'),
    meta: { title: '编辑资料' }
  },
  {
    path: '/care',
    name: 'care',
    component: () => import('@/views/CareView.vue'),
    meta: { title: '养宠日历', wide: true }
  },
  {
    path: '/pets',
    name: 'pet-profile',
    component: () => import('@/views/PetProfileView.vue'),
    meta: { title: '宠物档案' }
  },
  {
    path: '/member',
    name: 'member',
    component: () => import('@/views/MemberView.vue'),
    meta: { title: '会员权益' }
  },
  {
    path: '/inbox',
    name: 'inbox',
    component: () => import('@/views/InboxView.vue'),
    meta: { title: '消息中心' }
  },
  {
    path: '/returns',
    name: 'returns',
    component: () => import('@/shared/returns/ReturnList.vue'),
    meta: { title: '我的退货' }
  },
  {
    path: '/returns/new/:item',
    name: 'return-apply',
    component: () => import('@/shared/returns/ReturnDetail.vue'),
    meta: { title: '申请退货' }
  },
  {
    path: '/returns/:id',
    name: 'return-detail',
    component: () => import('@/shared/returns/ReturnDetail.vue'),
    meta: { title: '退货进度' }
  },
  {
    path: '/support',
    name: 'support',
    component: () => import('@/shared/support/SupportList.vue'),
    props: route => ({ staff: false, filters: route.query }),
    meta: { title: '售后与咨询' }
  },
  {
    path: '/support/:kind(order|booking)/:id',
    name: 'support-thread',
    component: () => import('@/shared/support/SupportThread.vue'),
    props: route => ({ staff: false, params: route.params, filters: route.query }),
    meta: { title: '联系商家' }
  },
  {
    path: '/coupons',
    name: 'coupons',
    component: () => import('@/views/CouponListView.vue'),
    meta: { title: '我的优惠券' }
  }
]

function getSafeRedirectPath(value) {
  const redirect = typeof value === 'string' ? value : ''
  return redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/'
}

export function createMobileRouter(pinia, routeDefinitions = routes) {
  const router = createRouter({
    history: createWebHashHistory(),
    routes: routeDefinitions,
    scrollBehavior: createScrollBehavior()
  })

  registerUnauthorizedHandler(() => {
    const authStore = useAuthStore(pinia)
    authStore.clearSession()

    const current = router.currentRoute.value
    if (current.matched.length && !current.meta.browse && !current.meta.public) {
      router.replace({
        path: '/login',
        query: { redirect: router.currentRoute.value.fullPath || '/' }
      })
    }
  })

  router.beforeEach(async (to) => {
    const authStore = useAuthStore(pinia)

    if (to.path === '/login' && typeof to.query.wechat_token === 'string' && to.query.wechat_token) {
      const redirectPath = getSafeRedirectPath(to.query.redirect)

      try {
        await authStore.consumeWechatOAuthToken(to.query.wechat_token)
        return redirectPath
      } catch {
        if (authStore.token) return { path: '/reconnect', query: { redirect: redirectPath }, replace: true }
        return {
          path: '/login',
          query: redirectPath === '/' ? {} : { redirect: redirectPath }
        }
      }
    }

    if (to.meta.public) {
      if (authStore.isAuthenticated && to.path === '/login') {
        return { path: '/' }
      }

      return true
    }

    if (to.meta.browse && !authStore.isAuthenticated) return true

    const authenticated = await authStore.ensureSession()

    if (to.meta.browse) return true

    if (!authenticated) {
      if (authStore.token) return { path: '/reconnect', query: { redirect: to.fullPath } }
      return {
        path: '/login',
        query: { redirect: to.fullPath }
      }
    }

    return true
  })

  router.afterEach((to, from, failure) => {
    if (failure) return
    // WebKit can switch a new fragment history entry back to auto. Vue Router
    // only records the outgoing position when this entry is in manual mode.
    if (window.history.scrollRestoration === 'auto') window.history.scrollRestoration = 'manual'
    document.title = to.name === 'home' ? 'PetLife · 宠物生活馆' : (to.meta.title || '商城') + ' · PetLife'
  })

  return router
}

const router = createMobileRouter()

export default router
