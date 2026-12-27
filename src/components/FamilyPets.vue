<script setup>
import { computed, ref } from 'vue'
import AvatarImage from './AvatarImage.vue'
import IconSvg from './IconSvg.vue'
import SkeletonBlock from './SkeletonBlock.vue'
import { useProfileStore } from '@/stores/profile'
import { useToast } from '@/composables/useToast'

const profile = useProfileStore()
const toast = useToast()
const error = ref('')
const more = ref(false)
const shown = computed(() => {
  if (more.value) return profile.pets
  const preferred = profile.pets.find(pet => pet.id === profile.preferredPetId)
  const list = profile.pets.slice(0, 3)
  if (preferred && !list.includes(preferred)) list[2] = preferred
  return list
})

async function choose(pet) {
  if (profile.saving || profile.petsLoading) return
  error.value = ''
  const id = profile.preferredPetId === pet.id ? null : pet.id
  try {
    await profile.preferPet(id)
    toast.success(id ? pet.name + ' 已设为常用宠物' : '已取消常用宠物')
  } catch (reason) {
    error.value = reason.message || '暂时无法保存常用宠物'
  }
}
function retry() {
  error.value = ''
  profile.fetchPets()
}
</script>

<template>
  <section class="family surface-card">
    <header>
      <h2>我的宠物</h2>
      <RouterLink to="/pets">管理档案<IconSvg name="arrow-right" :size="14" /></RouterLink>
    </header>
    <SkeletonBlock v-if="!profile.hasPets && profile.petsLoading" variant="text" :lines="3" />
    <div v-if="error || profile.petsError" class="problem" role="alert">
      {{ error || profile.petsError }}<button @click="retry">刷新档案</button>
    </div>
    <template v-if="profile.hasPets">
      <article v-for="pet in shown" :key="pet.id">
        <RouterLink :to="{ path: '/pets', query: { pet: pet.id } }">
          <AvatarImage :src="pet.avatar" :kind="pet.type" alt="" />
          <div>
            <h3>{{ pet.name }}</h3>
            <p>{{ [pet.breed, pet.age, pet.weight + ' kg'].filter(Boolean).join(' · ') }}</p>
          </div>
        </RouterLink>
        <button :aria-label="(profile.preferredPetId === pet.id ? '取消常用 ' : '设为常用 ') + pet.name"
          :aria-pressed="profile.preferredPetId === pet.id" :disabled="profile.saving || profile.petsLoading || !!profile.petsError"
          @click="choose(pet)">
          <IconSvg name="star" :size="16" />{{ profile.preferredPetId === pet.id ? '常用' : '设为常用' }}
        </button>
      </article>
      <button class="expand" v-if="profile.pets.length > 3" :aria-expanded="more" @click="more = !more">
        {{ more ? '收起档案' : '查看全部 ' + profile.pets.length + ' 只宠物' }}
      </button>
      <p class="note">常用宠物会优先出现在日历和适用的预约中，首页也会按它的种类推荐。</p>
    </template>
    <RouterLink v-else-if="!profile.petsLoading && !profile.petsError" to="/pets" class="create">
      <IconSvg name="plus" :size="18" />创建或恢复宠物档案
    </RouterLink>
  </section>
</template>

<style scoped>
.family { padding: 12px 17px 17px; }
header, article, a, button { display: flex; align-items: center; gap: 8px; }
header { justify-content: space-between; }
h2 { font-size: 18px; }
header a { min-height: 42px; font-size: 13px; color: var(--color-text-soft); gap: 3px; font-weight: 550; }
article { padding: 14px 0; }
article + article { border-top: 1px solid var(--color-border-soft); }
article a { min-width: 0; flex: 1; gap: 12px; overflow-wrap: anywhere; }
article a > div { min-width: 0; }
article img { flex: none; width: 48px; height: 48px; object-fit: cover; border-radius: 50%; }
h3 { font-size: 16px; font-weight: 670; }
p { font-size: 13px; line-height: 1.55; color: var(--color-text-soft); margin-top: 3px; }
article button { min-height: 40px; padding: 0 9px; border-radius: 20px; gap: 3px; color: var(--color-text-soft); background: var(--color-surface-warm); font-size: 12px; font-weight: 620; }
[aria-pressed=true] { color: #774100; background: #ffefbd; }
[aria-pressed=true] svg { fill: #ffc33f; }
.note { font-size: 12px; padding: 10px 12px; border-radius: 12px; background: var(--color-surface-soft); }
.create, .expand { min-height: 44px; color: var(--color-primary); font-size: 14px; font-weight: 640; margin: auto; }
.problem { font-size: 14px; color: var(--color-danger); }
.problem button { min-height: 40px; font-weight: 650; }
@media (min-width: 880px) {
  .family { padding: 18px 24px 22px; }
  article { padding: 19px 0; }
  article img { width: 58px; height: 58px; }
  article button { font-size: 13px; padding: 0 13px; }
  h2 { font-size: 20px; }
  h3 { font-size: 18px; }
  p { font-size: 14px; }
  .note { font-size: 13px; }
}
@media (max-width: 360px) {
  article a { gap: 7px; }
  article img { width: 37px; height: 37px; }
  article button { padding: 0 7px; }
}
@media (hover:hover) {
  article button:hover, a:hover { color: var(--color-primary); }
}
</style>
