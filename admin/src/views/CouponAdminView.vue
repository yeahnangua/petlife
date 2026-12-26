<script setup>
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { onMounted, reactive, ref } from 'vue'
import {
  createCouponCampaign,
  issueCoupon,
  listCouponCampaigns,
  listUserCoupons,
  updateCouponCampaign,
  updateUserCoupon
} from '@/api/coupons'

const loading = ref(false)
const saving = ref(false)
const error = ref('')
const campaigns = ref([])
const issuedCoupons = ref([])
const issueUserId = ref('')
const notice = ref('')
const publishing = ref(null)
const appliedUserId = ref('u_demo_001')
const issuedFilterUserId = ref('u_demo_001')

const campaignStatusText = {
  active: '启用',
  disabled: '停用'
}

const userCouponStatusText = {
  available: '可用',
  used: '已使用',
  disabled: '已停用',
  expired: '已过期'
}

const couponTargetText = {
  product: '商品券',
  service: '预约服务券',
  universal: '通用券'
}

const couponTargetOptions = [
  { value: 'product', label: '商品券' },
  { value: 'service', label: '预约服务券' },
  { value: 'universal', label: '通用券' }
]

// The API stores UTC, while the datetime-local fields use the store's UTC+8 clock.
function storeTime(timestamp) {
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 19)
}

function apiTime(input) {
  return new Date(input + '+08:00').toISOString().slice(0, 19).replace('T', ' ')
}

function defaultCampaign() {
  const start = Date.now()
  return {
    name: '', description: '', discount_amount: 0, min_order_amount: 0,
    target_type: 'product', total_limit: 0, self_claim: false,
    valid_from: storeTime(start), valid_to: storeTime(start + 30 * 86400000)
  }
}

const campaignForm = reactive(defaultCampaign())

function utcTimestamp(value) {
  return Date.parse(value?.replace(' ', 'T') + 'Z')
}

function expired(campaign) {
  return utcTimestamp(campaign.valid_to) < Date.now()
}

function issueLabel(campaign) {
  if (expired(campaign)) return '已过期'
  if (campaign.total_limit && campaign.issued_count >= campaign.total_limit) return '已发完'
  return '发放'
}

async function loadPage() {
  loading.value = true
  error.value = ''

  try {
    const [campaignData, issuedData] = await Promise.all([
      listCouponCampaigns(),
      fetchIssuedCoupons()
    ])
    campaigns.value = campaignData.list || []
    issuedCoupons.value = issuedData.list || []
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '优惠券加载失败'
  } finally {
    loading.value = false
  }
}

function fetchIssuedCoupons() {
  return listUserCoupons({ user_id: issuedFilterUserId.value.trim() })
}

async function filterIssuedCoupons() {
  if (loading.value || saving.value) return
  const userId = issuedFilterUserId.value.trim()
  loading.value = true
  error.value = ''

  try {
    const data = await fetchIssuedCoupons()
    appliedUserId.value = userId
    issuedCoupons.value = data.list || []
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '用户券加载失败'
  } finally {
    loading.value = false
  }
}

function formatCampaignStatus(status) {
  return campaignStatusText[status] || status
}

function formatUserCouponStatus(item) {
  const { status } = item
  if (status === 'available') {
    if (item.campaign_status === 'disabled') return '活动已停用'
    if (expired(item)) return '已过期'
    if (utcTimestamp(item.valid_from) > Date.now()) return '尚未生效'
  }
  return userCouponStatusText[status] || status
}

function formatCouponTarget(targetType) {
  return couponTargetText[targetType || 'product'] || targetType
}

function serializeCampaignForm() {
  return {
    ...(campaignForm.self_claim ? { self_claim: true } : {}),
    name: campaignForm.name.trim(),
    description: campaignForm.description.trim(),
    discount_amount: Number(campaignForm.discount_amount),
    min_order_amount: Number(campaignForm.min_order_amount),
    target_type: campaignForm.target_type,
    total_limit: Number(campaignForm.total_limit),
    valid_from: apiTime(campaignForm.valid_from),
    valid_to: apiTime(campaignForm.valid_to)
  }
}

async function submitCampaign() {
  if (saving.value || loading.value) return
  notice.value = ''
  if (!campaignForm.name.trim() || !campaignForm.description.trim()) {
    error.value = '请填写活动名称和说明'
    return
  }
  if (!campaignForm.valid_from || !campaignForm.valid_to ||
    apiTime(campaignForm.valid_to) <= apiTime(campaignForm.valid_from)) {
    error.value = '失效时间必须晚于生效时间'
    return
  }
  if (expired(serializeCampaignForm())) {
    error.value = '失效时间必须晚于当前时间'
    return
  }
  saving.value = true
  error.value = ''

  try {
    const data = await createCouponCampaign(serializeCampaignForm())
    campaigns.value = [data.item, ...campaigns.value]
    notice.value = '已创建活动「' + data.item.name + '」'
    Object.assign(campaignForm, defaultCampaign())
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '优惠券活动保存失败'
  } finally {
    saving.value = false
  }
}

async function updateCampaignStatus(campaign, status, selfClaim) {
  publishing.value = null
  saving.value = true
  notice.value = ''
  error.value = ''

  try {
    const data = await updateCouponCampaign(campaign.id, {
      ...(selfClaim === undefined ? {} : { self_claim: selfClaim }),
      name: campaign.name,
      description: campaign.description,
      discount_amount: campaign.discount_amount,
      min_order_amount: campaign.min_order_amount,
      target_type: campaign.target_type || 'product',
      total_limit: campaign.total_limit,
      status,
      valid_from: campaign.valid_from,
      valid_to: campaign.valid_to
    })
    campaigns.value = campaigns.value.map((item) => (item.id === data.item.id ? data.item : item))
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '活动状态更新失败'
  } finally {
    saving.value = false
  }
}

async function submitIssue(campaign) {
  if (saving.value || loading.value || !issueUserId.value.trim()) return
  saving.value = true
  notice.value = ''
  error.value = ''

  try {
    const data = await issueCoupon(campaign.id, { user_id: issueUserId.value.trim() })
    campaign.issued_count++
    notice.value = '已向 ' + data.item.user_id + ' 发放「' + campaign.name + '」'
    if (!appliedUserId.value || data.item.user_id === appliedUserId.value) {
      issuedCoupons.value = [data.item, ...issuedCoupons.value]
    }
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '发放优惠券失败'
  } finally {
    saving.value = false
  }
}

async function updateIssuedCouponStatus(couponId, status) {
  saving.value = true
  notice.value = ''
  error.value = ''

  try {
    const data = await updateUserCoupon(couponId, { status })
    issuedCoupons.value = issuedCoupons.value.map((item) => (item.id === data.item.id ? data.item : item))
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '用户券状态更新失败'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  loadPage()
})
</script>

<template>
  <section class="admin-list-page">
    <div class="admin-list-page__header">
      <div>
        <p class="admin-list-page__meta">优惠券管理</p>
        <h2>活动创建与用户发券</h2>
      </div>
    </div>

    <ConfirmDialog :open="!!publishing" title="向所有会员开放领券？"
      :desc="publishing ? '活动「' + publishing.name + '」将出现在会员券包。每个账号限领一次，定向发放和自领共用发行上限。' : ''"
      confirm-label="开放自领" @cancel="publishing = null"
      @confirm="updateCampaignStatus(publishing, publishing.status, true)" />

    <form class="coupon-form" @submit.prevent="submitCampaign">
      <label>
        <span>活动名称</span>
        <input v-model="campaignForm.name" required data-test="campaign-name" />
      </label>
      <label>
        <span>说明</span>
        <input v-model="campaignForm.description" required data-test="campaign-description" />
      </label>
      <label>
        <span>优惠金额</span>
        <input v-model="campaignForm.discount_amount" type="number" min="1" required data-test="campaign-discount" />
      </label>
      <label>
        <span>使用门槛</span>
        <input v-model="campaignForm.min_order_amount" type="number" min="0" data-test="campaign-threshold" />
      </label>
      <label>
        <span>券类型</span>
        <select v-model="campaignForm.target_type" data-test="campaign-target">
          <option v-for="item in couponTargetOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </label>
      <label>
        <span>发行上限（0 为不限）</span>
        <input v-model="campaignForm.total_limit" type="number" min="0" data-test="campaign-limit" />
      </label>
      <label>
        <span>生效时间（北京时间）</span>
        <input v-model="campaignForm.valid_from" required type="datetime-local" step="1" data-test="campaign-valid-from" />
      </label>
      <label>
        <span>失效时间（北京时间）</span>
        <input v-model="campaignForm.valid_to" required type="datetime-local" step="1" data-test="campaign-valid-to" />
      </label>
      <label>
        <span>领券方式</span>
        <select v-model="campaignForm.self_claim" data-test="campaign-public">
          <option :value="false">仅后台发放</option>
          <option :value="true">开放会员自领 · 每人限领一次</option>
        </select>
      </label>
      <button type="submit" class="button-primary" :disabled="saving || loading" data-test="create-campaign">
        {{ campaignForm.self_claim ? '创建并开放自领' : '创建优惠券' }}
      </button>
    </form>

    <p v-if="error" role="alert" class="admin-list-page__error">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>

    <div class="coupon-issue">
      <label>
        <span>发放用户 ID</span>
        <input v-model="issueUserId" placeholder="请输入接收优惠券的用户 ID" :disabled="saving" data-test="issue-user-id" />
      </label>
    </div>

    <div v-if="loading" class="admin-list-page__state">正在加载优惠券...</div>
    <div v-else class="admin-table">
      <header class="admin-table__row admin-table__row--head coupon-row">
        <span>活动</span>
        <span>规则</span>
        <span>状态</span>
        <span>发行</span>
        <span>操作</span>
      </header>
      <article v-for="item in campaigns" :key="item.id" class="admin-table__row coupon-row">
        <span data-label="名称">{{ item.name }}
          <small>{{ item.self_claim ? '会员可自领' : '仅后台发放' }}</small>
          <small>至 {{ storeTime(utcTimestamp(item.valid_to)).replace('T', ' ') }}</small>
        </span>
        <span data-label="优惠内容">{{ formatCouponTarget(item.target_type) }} · 满 {{ item.min_order_amount }} 减 {{ item.discount_amount }} · {{ item.description }}</span>
        <span data-label="状态">{{ formatCampaignStatus(item.status) }}</span>
        <span data-label="发行">{{ item.issued_count }} / {{ item.total_limit || '不限' }}</span>
        <div class="admin-table__actions">
          <button type="button" :disabled="saving || !issueUserId.trim() || item.status === 'disabled' || issueLabel(item) !== '发放'" :data-test="`issue-${item.id}`" @click="submitIssue(item)">{{ issueLabel(item) }}</button>
          <button v-if="item.self_claim" type="button" :disabled="saving || loading"
            title="已发出的券仍可使用" @click="updateCampaignStatus(item, item.status, false)">关闭自领</button>
          <button v-else-if="item.status === 'active' && issueLabel(item) === '发放'" type="button"
            :disabled="saving || loading" @click="publishing = item">开放自领</button>
          <button
            v-if="item.status === 'disabled'"
            type="button"
            :disabled="saving || loading"
            :data-test="`enable-${item.id}`"
            @click="updateCampaignStatus(item, 'active')"
          >
            启用
          </button>
          <button
            v-else
            type="button"
            :disabled="saving || loading"
            :data-test="`disable-${item.id}`"
            @click="updateCampaignStatus(item, 'disabled')"
          >
            停用
          </button>
        </div>
      </article>
      <p v-if="!campaigns.length" class="admin-list-page__state">暂无活动，请先创建优惠券。</p>
    </div>

    <section class="issued-section">
      <div class="issued-section__header">
        <h3>用户券</h3>
        <div class="coupon-filter">
          <label>
            <span>筛选用户 ID</span>
            <input
              v-model="issuedFilterUserId" :disabled="loading || saving" placeholder="留空查询全部用户"
              data-test="coupon-filter-user-id"
              @keyup.enter="filterIssuedCoupons"
            />
          </label>
          <button
            type="button"
            class="button-primary"
            :disabled="loading || saving"
            data-test="filter-user-coupons"
            @click="filterIssuedCoupons"
          >
            查询用户券
          </button>
        </div>
      </div>
      <div class="admin-table">
        <header class="admin-table__row admin-table__row--head issued-row">
          <span>券</span>
          <span>用户</span>
          <span>状态</span>
          <span>操作</span>
        </header>
        <article v-for="item in issuedCoupons" :key="item.id" class="admin-table__row issued-row">
          <span data-label="券">{{ item.name }} · {{ formatCouponTarget(item.target_type) }}</span>
          <span data-label="用户">{{ item.user_id }}</span>
          <span data-label="状态">{{ formatUserCouponStatus(item) }}</span>
          <div class="admin-table__actions">
            <button
              v-if="item.status === 'disabled'"
              type="button"
              :disabled="saving || loading"
              :data-test="`enable-${item.id}`"
              @click="updateIssuedCouponStatus(item.id, 'available')"
            >
              启用
            </button>
            <button
              v-else-if="item.status === 'available'"
              type="button"
              :disabled="saving || loading"
              :data-test="`disable-${item.id}`"
              @click="updateIssuedCouponStatus(item.id, 'disabled')"
            >
              停用
            </button>
          </div>
        </article>
        <p v-if="!loading && !issuedCoupons.length" class="admin-list-page__state">没有查到用户券。</p>
      </div>
    </section>
  </section>
</template>

<style scoped>
.admin-list-page {
  display: grid;
  gap: 18px;
}

.admin-list-page__header,
.admin-table__row,
.admin-table__actions,
.coupon-form,
.coupon-issue,
.issued-section__header,
.coupon-filter {
  display: flex;
  align-items: center;
}

.admin-list-page__header {
  justify-content: space-between;
}

.admin-list-page__meta {
  color: #476255;
  font-size: 12px;
}

.admin-list-page__state,
.admin-list-page__error {
  padding: 16px;
  border-radius: 18px;
  background: #fff7ef;
}

.admin-list-page__error {
  color: #b4472f;
}

.coupon-form,
.coupon-issue,
.coupon-filter {
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
}

.coupon-form,
.coupon-issue {
  padding: 16px;
  border-radius: 18px;
  background: #f4f7f1;
}

.coupon-form label,
.coupon-issue label,
.coupon-filter label {
  display: grid;
  gap: 6px;
  flex: 1 1 195px;
  min-width: 0;
  font-size: 12px;
  color: #476255;
}

.coupon-form input,
.coupon-form select,
.coupon-issue input,
.coupon-filter input {
  min-height: 42px;
  padding: 0 10px;
  border: 1px solid #d9e2d7;
  border-radius: 10px;
  background: #fff;
  color: #33261f;
}

.admin-table {
  overflow: hidden;
  border: 1px solid #d9e2d7;
  border-radius: 18px;
  background: #f4f7f1;
}

.admin-table__row {
  min-height: 54px;
  padding: 0 16px;
  border-bottom: 1px solid #f0dfd0;
}

.admin-table__row:last-child {
  border-bottom: 0;
}

.admin-table__row--head {
  min-height: 42px;
  background: #f5e8db;
  color: #7c5c45;
  font-size: 12px;
  font-weight: 700;
}

.coupon-row {
  display: grid;
  grid-template-columns: 1.1fr 1.6fr 0.7fr 0.8fr 1fr;
  gap: 12px;
}

.issued-row {
  display: grid;
  grid-template-columns: 1.4fr 1fr 0.8fr 1fr;
  gap: 12px;
}

.admin-table__actions {
  gap: 8px;
  flex-wrap: wrap;
  padding-block: 8px;
}

.admin-table__actions button,
.button-primary {
  min-height: 34px;
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  background: #2f251f;
  color: #fff8f0;
  cursor: pointer;
}

.admin-table__actions button:disabled,
.button-primary:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.button-primary {
  background: #8f5f38;
}

.issued-section {
  display: grid;
  gap: 12px;
}

.issued-section__header {
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
small { display: block; color: #536e60; }
[role=status] { background: #eaf4e8; color: #284835; padding: 12px; border-radius: 12px; }
.coupon-form select, .coupon-form input, .coupon-issue input, .coupon-filter input { min-width: 0; width: 100%; font-size: 14px; }
</style>
