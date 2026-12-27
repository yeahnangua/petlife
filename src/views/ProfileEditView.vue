<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useDraftGuard } from '@/composables/useDraftGuard'
import { useAuthStore } from '@/stores/auth'
import { useBookingStore } from '@/stores/booking'
import EmptyState from '@/components/EmptyState.vue'
import FormField from '@/components/FormField.vue'
import ImageUploadField from '@/components/ImageUploadField.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { useProfileStore } from '@/stores/profile'

const route = useRoute()
const router = useRouter()
const profileStore = useProfileStore()
const auth = useAuthStore()
const booking = useBookingStore()
const baseline = ref('')
const stale = ref(false)

const uploading = ref(false)
const loading = ref(false)
const error = ref('')
const form = reactive({
  revision: undefined,
  nickname: '',
  phone: '',
  avatar: ''
})

const profile = computed(() => profileStore.profile)
const dirty = computed(() => baseline.value && JSON.stringify(form) !== baseline.value)
const { asking, decide } = useDraftGuard(() => dirty.value || uploading.value, () => profileStore.saving)
const returnTarget = computed(() => {
  const redirect = route.query.redirect
  return ['/member', '/profile'].includes(redirect) ? redirect : '/profile'
})
const submitDisabled = computed(() => {
  return (
    uploading.value || profileStore.saving || stale.value || !dirty.value ||
    !form.nickname.trim() ||
    !form.avatar.trim() ||
    !/^1\d{10}$/.test(form.phone.trim())
  )
})

function hydrateForm(value) {
  form.revision = value?.revision
  form.nickname = value?.nickname || ''
  form.phone = value?.phone || ''
  form.avatar = value?.avatar || ''
  baseline.value = JSON.stringify(form)
}

function goBack() {
  router.replace(returnTarget.value)
}

async function loadProfile() {
  loading.value = true
  error.value = ''

  await profileStore.fetchProfile()

  if (!profileStore.profile || profileStore.profileError) {
    error.value = profileStore.profileError || '个人资料加载失败'
    loading.value = false
    return
  }

  stale.value = false
  hydrateForm(profileStore.profile)
  loading.value = false
}

async function submitForm() {
  if (submitDisabled.value) return
  error.value = ''

  if (!form.nickname.trim()) {
    error.value = '请输入昵称'
    return
  }

  if (!/^1\d{10}$/.test(form.phone.trim())) {
    error.value = '请输入 11 位手机号'
    return
  }

  if (!form.avatar.trim()) {
    error.value = '请先上传头像'
    return
  }

  try {
    const oldPhone = profile.value.phone
    const saved = await profileStore.updateProfile(form)
    if (auth.user?.id === saved.id) {
      Object.assign(auth.user, { nickname: saved.nickname, phone: saved.phone, avatar_url: saved.avatar })
      if (booking.phone === oldPhone) booking.phone = saved.phone
    }
    baseline.value = ''
    router.replace(returnTarget.value)
  } catch (requestError) {
    stale.value = requestError.status === 409
    error.value = requestError instanceof Error ? requestError.message : '个人资料保存失败'
  }
}

onMounted(() => {
  loadProfile()
})
</script>

<template>
  <div class="pedit page-pad">
    <div v-if="loading" class="pedit__stack">
      <SkeletonBlock variant="avatar" />
      <SkeletonBlock variant="text" :lines="3" />
    </div>

    <EmptyState
      v-else-if="error && !baseline"
      title="个人资料加载失败"
      :description="error"
      action-label="重试"
      @action="loadProfile()"
    />

    <form v-else @submit.prevent="submitForm">
      <section class="pedit__card surface-card">
        <div class="pedit__avatar-row" :inert="profileStore.saving">
          <ImageUploadField v-model="form.avatar" @busy="uploading = $event" label="头像" hint="JPG / PNG" />
        </div>

        <FormField label="昵称" required>
          <input v-model="form.nickname" :disabled="profileStore.saving" maxlength="40" required autocomplete="nickname" placeholder="想被怎么称呼？" />
        </FormField>

        <FormField label="手机号" required hint="11 位手机号，用于门店联系">
          <input v-model="form.phone" :disabled="profileStore.saving" maxlength="11" required autocomplete="tel-national" type="tel" placeholder="例如 13527882788" />
        </FormField>

        <p v-if="error" role="alert" class="pedit__error">{{ error }}</p>
        <button v-if="stale" class="button-secondary" type="button" @click="loadProfile">放弃本次修改，载入最新资料</button>
      </section>

      <div class="pedit__actions">
        <button type="button" class="button-secondary" :disabled="profileStore.saving" @click="goBack">取消</button>
        <button
          type="submit"
          class="button-primary"
          :disabled="submitDisabled"
        >
          {{ profileStore.saving ? '保存中…' : '保存资料' }}
        </button>
      </div>
    </form>
    <ConfirmDialog :open="asking" title="放弃个人资料修改？" desc="离开后，尚未保存的内容会丢失。" danger
      confirm-label="放弃修改" @cancel="decide(false)" @confirm="decide(true)" />
  </div>
</template>

<style scoped>
.pedit {
  display: grid;
  gap: var(--space-4);
  padding-top: var(--space-2);
  padding-bottom: var(--space-6);
  align-content: start;
}

form { display: grid; gap: 16px; }
.pedit__stack {
  display: grid;
  gap: var(--space-4);
  padding-top: var(--space-4);
}

.pedit__card {
  display: grid;
  gap: var(--space-5);
  padding: var(--space-5);
  border-radius: var(--radius-xl);
}

.pedit__avatar-row {
  display: grid;
  justify-items: start;
}

.pedit__error {
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.pedit__actions {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: var(--space-3);
}
</style>
