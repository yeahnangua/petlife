import { loginDestination } from './destination'
import RecoveryView from '../../../src/shared/network/RecoveryView.vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { registerUnauthorizedHandler } from '@/api/auth'
import { useSessionStore } from '@/stores/session'
import LoginView from '@/views/LoginView.vue'

function loginRoute(to) {
  return to.path === '/' || to.path === '/login' || !to.matched.length
    ? { path: '/login' }
    : { path: '/login', query: { redirect: to.fullPath } }
}

export function createAdminRouter(pinia) {
  const router = createRouter({
    history: createWebHashHistory(),
    scrollBehavior(to, from, savedPosition) {
      if (savedPosition) return savedPosition
      if (to.path !== from.path && window.scrollY) return { top: 0 }
    },
    routes: [
      {
        path: '/:pathMatch(.*)*',
        component: RecoveryView,
        props: { standalone: true },
        meta: { title: '页面不存在' }
      },
      {
        path: '/login',
        name: 'login',
        component: LoginView,
        meta: { title: '管理员登录' }
      },
      {
        path: '/',
        component: () => import('@/layouts/AdminLayout.vue'),
        children: [
          {
            path: '',
            name: 'dashboard',
            component: () => import('@/views/DashboardView.vue'),
            meta: { title: '后台概览' }
          },
          {
            path: 'categories',
            name: 'categories',
            component: () => import('@/views/CategoryAdminView.vue'),
            meta: { title: '商品分类' }
          },
          {
            path: 'products',
            name: 'products',
            component: () => import('@/views/ProductAdminView.vue'),
            meta: { title: '商品与库存' }
          },
          {
            path: 'markdowns',
            name: 'markdowns',
            component: () => import('@/views/MarkdownsView.vue'),
            meta: { title: '会员价调整' }
          },
          {
            path: 'stock-plan',
            name: 'stock-plan',
            component: () => import('@/views/StockPlanView.vue'),
            meta: { title: '补货与入库' }
          },
          {
            path: 'services',
            name: 'services',
            component: () => import('@/views/ServiceAdminView.vue'),
            meta: { title: '到店服务' }
          },
          {
            path: 'stores',
            name: 'stores',
            component: () => import('@/views/StoreAdminView.vue'),
            meta: { title: '门店管理' }
          },
          {
            path: 'time-slots',
            name: 'time-slots',
            component: () => import('@/views/TimeSlotAdminView.vue'),
            meta: { title: '预约时段' }
          },
          {
            path: 'orders',
            name: 'orders',
            component: () => import('@/views/OrderAdminView.vue'),
            meta: { title: '订单履约' }
          },
          {
            path: 'bookings',
            name: 'bookings',
            component: () => import('@/views/BookingAdminView.vue'),
            meta: { title: '预约管理' }
          },
          {
            path: 'schedule',
            name: 'schedule',
            component: () => import('@/views/ScheduleView.vue'),
            meta: { title: '门店日程' }
          },
          {
            path: 'returns',
            name: 'returns',
            component: () => import('../../../src/shared/returns/ReturnList.vue'),
            props: { staff: true },
            meta: { title: '退货管理' }
          },
          {
            path: 'returns/:id',
            name: 'return-detail',
            component: () => import('../../../src/shared/returns/ReturnDetail.vue'),
            props: { staff: true },
            meta: { title: '处理退货' }
          },
          {
            path: 'support',
            name: 'support',
            component: () => import('../../../src/shared/support/SupportList.vue'),
            props: route => ({ staff: true, filters: route.query }),
            meta: { title: '售后与咨询' }
          },
          {
            path: 'support/:kind(order|booking)/:id',
            name: 'support-thread',
            component: () => import('../../../src/shared/support/SupportThread.vue'),
            props: route => ({ staff: true, params: route.params, filters: route.query }),
            meta: { title: '售后详情' }
          },
          {
            path: 'reviews',
            name: 'reviews',
            component: () => import('@/views/ReviewsView.vue'),
            meta: { title: '评价管理' }
          },
          {
            path: 'coupons',
            name: 'coupons',
            component: () => import('@/views/CouponAdminView.vue'),
            meta: { title: '优惠券管理' }
          }
        ]
      }
    ]
  })

  registerUnauthorizedHandler(() => {
    const sessionStore = useSessionStore(pinia)
    sessionStore.logout(true)
    router.replace(loginRoute(router.currentRoute.value))
  })

  router.beforeEach((to) => {
    const sessionStore = useSessionStore(pinia)

    if (to.path === '/login' && sessionStore.isAuthenticated) {
      return loginDestination(router, to.query.redirect)
    }

    if (to.path !== '/login' && !sessionStore.isAuthenticated) {
      return loginRoute(to)
    }

    return true
  })

  router.afterEach((to) => {
    if (typeof document !== 'undefined') {
      document.title = `${to.meta.title || '后台管理'} · PetLife Admin`
    }
  })

  return router
}
