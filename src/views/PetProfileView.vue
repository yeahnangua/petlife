<script setup>
import { useRoute } from 'vue-router'
import { computed, onMounted, ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PetCard from '@/components/PetCard.vue'
import PetEditor from '@/components/PetEditor.vue'
import PetJournal from '@/components/PetJournal.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { archivePet, getPets } from '@/api/user'
import { adaptPet } from '@/adapters/profile'
import { useProfileStore } from '@/stores/profile'

const profile = useProfileStore()
const route = useRoute()
const editing = ref(null)
const pending = ref(null)
const archived = ref(false)
const archive = ref([])
const busy = ref(false)
const loading = ref(true)
const error = ref('')
const journalKey = ref(0)
const pets = computed(() => archived.value ? archive.value : profile.pets)
const selected = computed(() => archived.value ? null : profile.selectedPet)
async function reload() {
  editing.value = null
  error.value = ''
  loading.value = true
  try {
    if (archived.value) archive.value = (await getPets(true)).list.map(adaptPet)
    else {
      await profile.fetchPets()
      if (!journalKey.value && profile.pets.some(p => p.id === route.query.pet)) profile.setSelectedPet(route.query.pet)
      error.value = profile.petsError
    }
    journalKey.value++
  } catch (reason) {
    error.value = reason.message || '档案加载失败'
  } finally {
    loading.value = false
  }
}
onMounted(reload)

function showArchive(state) {
  if (archived.value === state) return
  archived.value = state
  reload()
}

function saved(pet) {
  editing.value = null
  error.value = ''
  profile.setSelectedPet(pet.id)
  journalKey.value++
}

function updateWeight(pet) {
  const index = profile.pets.findIndex(item => item.id === pet.id)
  if (index !== -1) profile.pets.splice(index, 1, pet)
}

async function changeArchive(pet, action) {
  pending.value = null
  busy.value = true
  error.value = ''
  try {
    if (action === 'delete') await profile.deletePet(pet.id, pet.revision)
    else await archivePet(pet.id, action === 'archive', pet.revision)
    archived.value = false
    await reload()
    if (action === 'restore' && !error.value) profile.setSelectedPet(pet.id)
  } catch (reason) {
    error.value = reason.message || '操作未完成'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="pets page-pad">
    <header>
      <h1 class="font-display">宠物档案</h1>
      <button v-if="!archived" class="button-primary" type="button" :disabled="busy || loading" @click="editing = {}">
        <IconSvg name="plus" :size="16" /> 新增宠物
      </button>
    </header>
    <nav aria-label="档案状态">
      <button v-for="state in [false, true]" :key="String(state)" type="button" :disabled="busy || loading"
        :aria-pressed="archived === state" @click="showArchive(state)">
        {{ state ? '已归档' : '我的宠物' }}
      </button>
    </nav>
    <SkeletonBlock v-if="loading" variant="card" />
    <EmptyState v-else-if="error" title="暂时无法更新档案" :description="error" action-label="重新加载" @action="reload" />
    <div v-else-if="pets.length" class="panes" :class="{ archived }">
      <div class="stack">
        <div v-for="pet in pets" :key="pet.id" class="row">
          <PetCard :pet="pet" :active="selected?.id === pet.id" :editable="!archived" :static-card="archived"
            :disabled="busy" @select="profile.setSelectedPet(pet.id)" @edit="editing = pet" />
          <button v-if="archived" type="button" class="button-secondary" :disabled="busy"
            @click="changeArchive(pet, 'restore')">恢复档案</button>
        </div>
      </div>
      <article v-if="selected" class="record surface-card">
        <h2>{{ selected.name }}的成长记录</h2>
        <p v-if="selected.birthday">生日 · {{ selected.birthday }}</p>
        <p v-if="selected.allergies.length">过敏信息 · {{ selected.allergies.join('、') }}</p>
        <p v-if="selected.preferences.length">服务偏好 · {{ selected.preferences.join('、') }}</p>
        <RouterLink class="care-link" :to="{ path: '/care', query: { pet: selected.id } }">
          <IconSvg name="calendar" :size="18" />养宠日历 <IconSvg name="arrow-right" :size="15" />
        </RouterLink>
        <PetJournal :open-weight="route.query.weight === '1' && selected.id === route.query.pet" :key="journalKey" :pet="selected" @updated="updateWeight" @busy="busy = $event"
          @reload="reload" @remove="action => pending = { pet: selected, action }" />
      </article>
    </div>
    <EmptyState v-else-if="archived" icon="paw" title="暂无已归档的宠物" description="归档后会保留体重和到店记录，随时可以恢复。" />
    <EmptyState v-else icon="paw" title="还没有宠物档案" description="添加宠物，开始记录体重和预约到店服务。"
      action-label="创建档案" @action="editing = {}" />
    <PetEditor v-if="editing" :pet="editing.id ? editing : undefined" @saved="saved" @reload="reload" @close="editing = null" />
    <ConfirmDialog :open="!!pending" :danger="pending?.action === 'delete'"
      :title="pending?.action === 'delete' ? '删除宠物档案？' : '归档后暂停新预约？'"
      :desc="pending?.action === 'delete' ? pending.pet.name + ' 的档案和全部体重记录会永久删除。' :
        '归档后会暂停显示照护计划，保留原日期和历史记录。恢复后可继续使用。'"
      :confirm-label="pending?.action === 'delete' ? '确认删除' : '确认归档'"
      @confirm="changeArchive(pending.pet, pending.action)" @cancel="pending = null" />
  </div>
</template>

<style scoped>
.care-link { display: flex; align-items: center; padding: 0 14px; gap: 8px; border-radius: 14px; font-size: 14px; font-weight: 650; min-height: 45px; color: var(--color-primary); background: var(--color-primary-tint); margin-top: 14px; }
.care-link svg:last-child { margin-left: auto; }
.pets, .panes, .stack, .row { display: grid; gap: 14px; align-content: start; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.pets { padding-block: 12px 32px; }
header, nav { display: flex; gap: 10px; align-items: center; justify-content: space-between; }
h1 { font-size: 24px; }
header button { min-height: 44px; font-size: 14px; padding: 0 16px; gap: 6px; }
nav { justify-content: flex-start; border-bottom: 1px solid var(--color-border); }
nav button { font-size: 15px; min-height: 44px; padding: 0 10px; color: var(--color-text-soft); border-bottom: 3px solid transparent; }
nav [aria-pressed=true] { border-color: var(--color-primary-deep); color: var(--color-primary-deep); font-weight: 600; }
.record { padding: 18px; border-radius: 22px; overflow-wrap: anywhere; }
h2 { font-size: 20px; }
.record > p { margin-top: 8px; color: var(--color-text-soft); font-size: 14px; line-height: 1.6; }
@media (min-width: 780px) {
  .panes:not(.archived) { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 26px; align-items: start; }
  .archived .stack { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
  .record { padding: 28px; }
}
</style>
