<script setup>
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import AccountQueue from '@/components/AccountQueue.vue'
import MemberActions from '@/components/MemberActions.vue'
import AvatarImage from '@/components/AvatarImage.vue'
import FamilyPets from '@/components/FamilyPets.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import { useInboxStore } from '@/stores/inbox'
import { slotText } from '@/lib/storeTime'

const router = useRouter()
const inbox = useInboxStore()
const toast = useToast()
const auth = useAuthStore()
const store = useProfileStore()
onMounted(() => {
  store.fetchProfile()
  store.fetchPets()
})

const profile = computed(() => store.profile)
const phone = computed(() => {
  const value = profile.value?.phone || ''
  return /^1\d{10}$/.test(value) ? value.slice(0, 3) + '••••' + value.slice(-4) : '设置联系方式'
})
const level = computed(() => profile.value?.level?.replace(/^PetLife\s*[· ]\s*/, '') || '会员')
const calendarText = computed(() => {
  const care = profile.value?.care
  if (!care) return '照护计划与到店预约'
  if (care.overdue || care.today) return [care.today && '今天 ' + care.today + ' 件', care.overdue && '逾期 ' + care.overdue + ' 件'].filter(Boolean).join(' · ')
  return care.next ? '下次照护 ' + care.next : '安排日常照护，查看预约和生日'
})
const edit = { path: '/profile/edit', query: { redirect: '/profile' } }
const functions = [
  { label: '消息中心', icon: 'bell', to: '/inbox' },
  { label: '我的候补', icon: 'clock', to: '/waitlist' },
  { label: '我的退货', icon: 'box', to: '/returns' },
  { label: '售后与咨询', icon: 'chat', to: '/support' },
  { label: '收藏与足迹', icon: 'heart', to: '/collection' },
  { label: '购物车', icon: 'cart', to: '/cart' },
  { label: '会员权益', icon: 'star', to: '/member' },
  { label: '我的优惠券', icon: 'coupon', to: '/coupons' },
  { label: '收货地址', icon: 'location', to: '/addresses' },
  { label: '编辑资料', icon: 'edit', to: edit }
]
async function logout() {
  try {
    await auth.logout()
  } catch {
    toast.error('本机已退出，服务器暂时无法连接')
  } finally {
    router.replace('/login')
  }
}
</script>

<template>
  <div class="me page-pad">
    <div class="account">
      <SkeletonBlock v-if="store.profileLoading && !profile" variant="card" />
      <EmptyState v-else-if="!profile" title="暂时无法获取个人资料" :description="store.profileError"
        action-label="重新加载" @action="store.fetchProfile()" />
      <template v-else>
        <div v-if="store.profileError" class="problem" role="alert">
          暂时无法更新资料，当前为上次结果。<button @click="store.fetchProfile()">重试</button>
        </div>
        <section class="club surface-card">
          <div class="hero">
            <RouterLink class="member" to="/member"><IconSvg name="star" :size="15" />{{ level }}<IconSvg name="arrow-right" :size="12" /></RouterLink>
            <RouterLink class="identity" :to="edit" title="编辑个人资料">
              <AvatarImage :src="profile.avatar" alt="" />
              <div>
                <h1 class="font-display">{{ profile.nickname }}<IconSvg name="edit" :size="14" /></h1>
                <p>{{ phone }}</p>
              </div>
            </RouterLink>
          </div>
          <div class="benefits">
            <RouterLink to="/member"><strong>{{ profile.points }}</strong>会员积分</RouterLink>
            <RouterLink to="/coupons"><strong>{{ profile.couponCount }}</strong>可用优惠券</RouterLink>
            <RouterLink to="/member"><strong>¥{{ profile.stats.savedAmount }}</strong>用券节省</RouterLink>
          </div>
        </section>
        <MemberActions />
        <section class="orders surface-card">
          <header>
            <h2>订单与预约</h2>
            <RouterLink to="/orders">我的订单<IconSvg name="arrow-right" :size="14" /></RouterLink>
          </header>
          <AccountQueue :stats="profile.stats" />
          <RouterLink class="action" to="/replenishment">
            <IconSvg name="cart" />
            <span>常购清单<small>按上次规格一起补货</small></span>
            <IconSvg name="arrow-right" :size="15" />
          </RouterLink>
          <RouterLink v-if="profile.pickup" class="action" :to="'/orders/' + profile.pickup.id">
            <IconSvg name="box" />
            <span>查看自提码<small>{{ profile.pickup.store }} · {{ profile.pickup.hours }}</small></span>
            <IconSvg name="arrow-right" :size="15" />
          </RouterLink>
          <RouterLink v-if="profile.visit" class="action" :to="'/bookings/' + profile.visit.id">
            <IconSvg name="clock" />
            <span>{{ profile.visit.pet }} · {{ profile.visit.title }}
              <small>{{ profile.visit.date }} {{ slotText({ start: profile.visit.start_snapshot, label: profile.visit.time_slot_label_snapshot }) }} · {{ profile.visit.store }}</small>
            </span>
            <IconSvg name="arrow-right" :size="15" />
          </RouterLink>
        </section>
      </template>
    </div>
    <div class="pets">
      <RouterLink to="/care" class="care">
        <span class="calendar"><IconSvg name="calendar" :size="29" /></span>
        <div><h2>养宠日历</h2><p>{{ calendarText }}</p></div>
        <IconSvg class="paw" name="paw" :size="97" :stroke="1.3" />
        <span class="arrow"><IconSvg name="arrow-right" :size="17" /></span>
      </RouterLink>
      <FamilyPets />
    </div>
    <section class="functions surface-card">
      <header>
        <h2>常用功能</h2>
        <button class="logout" type="button" data-test="profile-logout" @click="logout"><IconSvg name="logout" :size="16" />退出登录</button>
      </header>
      <nav aria-label="常用功能">
        <button v-for="item in functions" :key="item.label" type="button" @click="router.push(item.to)">
          <span><IconSvg :name="item.icon" :size="22" /></span>{{ item.label }}
          <small v-if="item.to === '/inbox' && inbox.unread">{{ inbox.unread }} 条未读</small>
          <small v-if="item.to === '/support' && profile?.supportAnswers">商家已回复 {{ profile.supportAnswers }}</small>
        </button>
      </nav>
    </section>
  </div>
</template>

<style scoped>
.me, .account, .pets { display: grid; grid-template-columns: minmax(0,1fr); gap: 14px; align-content: start; }
.me { max-width: 1190px; padding-block: 16px 24px; margin: auto; }
.club { container-type: inline-size; overflow: hidden; border-radius: 24px; border-color: #f6d697; }
.hero { background: #ffde83 url('/images/studio/friends-sm.webp') center right / cover no-repeat; aspect-ratio: 3; padding: 15px 17px; display: flex; flex-direction: column; align-items: start; justify-content: center; gap: 10px; }
.member, .identity, .benefits, header, header a, header button, .action, .care { display: flex; align-items: center; }
.member { padding: 0 10px; min-height: 30px; border-radius: 18px; color: #694211; gap: 4px; font-size: 12px; font-weight: 650; background: #fff2ce; }
.identity { gap: 10px; min-height: 48px; max-width: 49%; }
.identity img { border: 2px solid white; border-radius: 50%; width: 48px; height: 48px; object-fit: cover; flex: none; }
.identity div { min-width: 0; }
.identity h1 { font-size: 21px; line-height: 1.2; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.identity h1 svg { margin-left: 5px; }
.identity p { color: #65401b; font-size: 12px; margin-top: 4px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.benefits { padding-block: 17px; }
.benefits a { flex: 1; text-align: center; font-size: 12px; color: var(--color-text-soft); min-width: 0; overflow-wrap: anywhere; }
.benefits a + a { border-left: 1px solid var(--color-border); }
.benefits strong { display: block; font: 770 22px/1.2 var(--font-display); color: var(--color-text); margin-bottom: 4px; }
header { justify-content: space-between; padding: 10px 17px 0; }
h2 { font-size: 18px; line-height: 1.35; }
header a, header button { min-height: 42px; font-size: 13px; color: var(--color-text-soft); gap: 4px; font-weight: 550; }
.orders .queue { border: 0; box-shadow: none; padding: 10px 0 18px; }
.action { gap: 12px; color: #7b3517; margin: 0 12px 12px; padding: 12px; background: var(--color-primary-tint); border-radius: 16px; }
.action span { flex: 1; font-size: 14px; font-weight: 650; overflow-wrap: anywhere; }
.action small { display: block; font-size: 13px; font-weight: 450; line-height: 1.5; margin-top: 4px; }
.care { gap: 14px; padding: 17px; position: relative; overflow: hidden; background: #e0eedf; color: #244831; border-radius: 21px; isolation: isolate; }
.care .calendar, .arrow, .functions nav span { display: grid; place-items: center; flex-shrink: 0; }
.calendar { width: 52px; height: 52px; color: white; background: #356a4c; border-radius: 16px; transform: rotate(-6deg); }
.care p { font-size: 13px; margin-top: 4px; line-height: 1.5; }
.paw { position: absolute; right: 28px; bottom: -22px; color: #cadfc8; z-index: -1; transform: rotate(-18deg); }
.arrow { background: #fff; color: var(--color-text); border-radius: 50%; width: 31px; height: 31px; margin-left: auto; }
.functions { grid-column: 1 / -1; }
.functions nav { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px 2px; padding: 8px 10px 20px; }
.functions nav button { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 7px; font-size: 13px; font-weight: 540; }
.functions nav span { background: #fff0e4; color: #a03e17; width: 44px; height: 44px; border-radius: 16px; }
.functions nav button:nth-child(3n + 2) span { background: #f9ecdb; color: #805317; }
.functions nav button:nth-child(3n) span { background: #e6eff0; color: #315864; }
.functions nav small { font-size: 11px; line-height: 1.45; color: #a53b16; }
.problem { font-size: 14px; color: var(--color-danger); }
.problem button { min-height: 40px; font-weight: 650; }
@media (min-width: 880px) {
  .me { grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 23px; padding-top: 26px; }
  .account, .pets { gap: 21px; }
  header { padding: 15px 24px 0; }
  .orders .queue { padding: 16px 0 25px; }
  .care { padding: 20px 24px; }
  h2 { font-size: 20px; }
  .functions nav { grid-template-columns: repeat(5,minmax(0,1fr)); padding: 13px 20px 25px; }
  .functions nav button, .benefits a, header a, .care p { font-size: 14px; }
  .functions nav span { width: 52px; height: 52px; border-radius: 19px; }
  .benefits { padding: 19px 0; }
  .benefits strong { font-size: 25px; }
}
@media (min-width: 1100px) {
  .functions nav { grid-template-columns: repeat(10,minmax(0,1fr)); }
}
@container (min-width: 455px) {
  .hero { padding-inline: 6%; gap: 16px; }
  .identity { gap: 14px; }
  .identity img { width: 60px; height: 60px; }
  .identity h1 { font-size: 26px; }
  .identity p { font-size: 14px; }
  .member { font-size: 13px; min-height: 33px; }
}
@media (max-width: 365px) {
  .hero { padding: 10px 12px; gap: 6px; }
  .identity { gap: 6px; }
  .identity img { width: 38px; height: 38px; }
  .identity p { font-size: 11px; }
  .functions nav { padding-inline: 4px; }
  .functions nav button { font-size: 12px; }
}
@media (hover: hover) {
  a:hover, button:hover { color: var(--color-primary); }
  .care:hover .arrow { background: #244831; color: white; }
  .functions nav button:hover span { box-shadow: inset 0 0 0 1.5px currentColor; }
}
</style>
