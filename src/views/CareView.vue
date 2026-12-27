<script setup>
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import AvatarImage from '@/components/AvatarImage.vue'
import CareBanner from '@/components/CareBanner.vue'
import CareCalendar from '@/components/CareCalendar.vue'
import CareEditor from '@/components/CareEditor.vue'
import CareTimeline from '@/components/CareTimeline.vue'
import CareEntry from '@/components/CareEntry.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { useCareCalendar } from '@/composables/useCareCalendar'
import { dayLabel, kinds, weekIndex } from '@/lib/care'

const router = useRouter()
const { calendar, today, day, pet, petMap, upcoming, count, late, onDay, completed, markers, editor, removing,
  conflict, error, busy, loading, selectDate, selectPet, create, change, reload } = useCareCalendar()
const disabled = computed(() => loading.value || busy.value || conflict.value)
const daily = ref()
const list = computed(() => [
  ...(day.value === today.value ? late.value : []), ...onDay.value, ...completed.value
])
async function jump(date) {
  await selectDate(date)
  await nextTick()
  daily.value?.focus({ preventScroll: true })
  daily.value?.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <div class="care page-pad" data-restore-list="care" :aria-busy="loading">
    <SkeletonBlock v-if="!calendar && loading" variant="card" />
    <EmptyState v-else-if="!calendar" title="日历加载失败" :description="error" action-label="重新加载" @action="reload" />
    <EmptyState v-else-if="!calendar.pets.length" icon="paw" title="先添加一位小伙伴"
      description="创建或恢复宠物档案后，就可以安排照护、记录生日和查看到店预约。"
      action-label="管理宠物档案" @action="router.push('/pets')" />
    <template v-else>
      <nav aria-label="选择宠物" class="pets">
        <button :aria-pressed="!pet" :disabled="busy" @click="selectPet('')"><IconSvg name="paw" :size="17" />全部</button>
        <button v-for="p in calendar.pets" :key="p.id" :aria-pressed="pet === p.id" :disabled="busy" @click="selectPet(p.id)">
          <AvatarImage :src="p.avatar_url" :kind="p.type" alt="" />{{ p.name }}
        </button>
        <RouterLink to="/pets">管理档案<IconSvg name="arrow-right" :size="13" /></RouterLink>
      </nav>
      <div v-if="error && !editor" role="alert" class="problem">
        {{ error }}<button @click="reload">刷新日历</button>
      </div>
      <div class="panes" :aria-busy="loading || busy">
        <div class="side">
          <CareBanner :today="today" :count="count" :late="late.length" :disabled="disabled" @add="create()" @today="jump(today)" />
          <CareCalendar :day="day" :today="today" :markers="markers" @select="selectDate" />
          <p class="hint">按北京时间显示。重复计划在完成后安排下一次。</p>
        </div>
        <div class="agenda">
          <section class="surface-card daily">
            <header>
              <h2 ref="daily" tabindex="-1" class="font-display" aria-live="polite">
                {{ day === today ? '今天' : dayLabel(day) }}<span>{{ day === today ? dayLabel(day) : '星期' + '一二三四五六日'[weekIndex(day)] }}</span>
              </h2>
              <button v-if="day >= today" :disabled="disabled" @click="create()"><IconSvg name="plus" :size="15" :stroke="2.4" />添加</button>
              <button v-else @click="selectDate(today)">回到今天</button>
            </header>
            <template v-if="list.length">
              <CareEntry v-for="item in list" :key="item.id || item.plan_id + '-' + item.revision"
                :item="item" :name="petMap.get(item.pet_id)?.name || '宠物'" :today="today" :busy="disabled"
                @edit="error = ''; editor = $event" @act="change" @remove="removing = $event" />
            </template>
            <div v-else class="nothing">
              <IconSvg name="leaf" :size="28" />
              <h3>{{ day < today ? '当天没有记录' : '这天还没有安排' }}</h3>
              <p v-if="day >= today">选一件日常小事，安排给{{ petMap.get(pet)?.name || '毛孩子' }}。</p>
              <div v-if="day >= today" class="suggestions">
                <button v-for="kind in ['groom', 'weigh', 'restock']" :key="kind" :disabled="disabled" @click="create(kind)">
                  {{ kinds[kind].suggestion }}
                </button>
              </div>
            </div>
          </section>
          <CareTimeline :calendar="calendar" :upcoming="upcoming" :pet="pet" :pet-map="petMap" @jump="jump" />
        </div>
      </div>
      <CareEditor v-if="editor" :item="editor" :today="today" :pets="calendar.pets" :busy="busy"
        :error="error" :conflict="conflict" @refresh="reload" @close="editor = null"
        @save="change('save', $event)" @remove="removing = $event" />
      <ConfirmDialog :open="!!removing" title="删除计划和全部完成记录？" :danger="true" confirm-label="确认删除"
        :desc="'“' + (removing?.title || '') + '”的历史记录会一起删除，操作无法撤销。'"
        @confirm="change('delete', removing)" @cancel="removing = null" />
    </template>
  </div>
</template>

<style scoped>
.care { max-width: 1180px; margin: auto; padding-block: 9px 24px; }
.pets, .pets button, .pets a, header, header button, header a, .problem { display: flex; align-items: center; }
.pets { gap: 8px; overflow-x: auto; scrollbar-width: thin; padding: 5px 3px 6px; margin: 0 -3px 9px; }
.pets button, .pets a { flex: none; gap: 6px; min-height: 42px; font-size: 14px; font-weight: 600; white-space: nowrap; }
.pets button { padding: 0 15px 0 9px; border-radius: 40px; background: white; border: 1px solid var(--color-border); }
.pets button:first-child { padding-left: 14px; }
.pets img { width: 26px; height: 26px; border-radius: 50%; object-fit: cover; }
.pets [aria-pressed=true] { background: #ffe6ce; color: #86330d; border-color: #d97d45; }
.pets a { color: var(--color-text-soft); font-size: 13px; margin-left: auto; }
.panes, .agenda, .side { display: grid; align-items: start; align-content: start; gap: 14px; grid-template-columns: minmax(0,1fr); }
.daily { padding: 11px 18px 2px; border-radius: 22px; }
header { justify-content: space-between; border-bottom: 1px solid var(--color-divider); padding-bottom: 6px; }
h2 { font-size: 19px; line-height: 1.3; scroll-margin-top: 140px; }
h2 span { font-weight: 500; font-size: 13px; color: var(--color-text-soft); margin-left: 9px; }
header button, header a { min-height: 40px; gap: 4px; color: var(--color-primary); font-weight: 620; font-size: 14px; }
.hint { font-size: 12px; color: var(--color-text-mute); text-align: center; }
.nothing { display: grid; justify-items: center; text-align: center; gap: 7px; padding: 28px 0; color: var(--color-text-soft); font-size: 14px; overflow-wrap: anywhere; }
.nothing svg { color: #60825b; }
.nothing h3 { font-size: 17px; color: var(--color-text); }
.suggestions { margin-top: 8px; display: flex; justify-content: center; flex-wrap: wrap; gap: 6px; }
.suggestions button { font-size: 13px; color: var(--color-primary); font-weight: 650; min-height: 40px; border-radius: 24px; background: var(--color-primary-tint); padding: 0 12px; }
.problem { padding: 12px; color: var(--color-danger); background: var(--color-danger-soft); font-size: 14px; gap: 12px; margin-bottom: 12px; border-radius: var(--radius-md); }
.problem button { flex: none; font-weight: 700; min-height: 40px; }
@media (min-width:800px) {
  .panes { grid-template-columns: minmax(330px, 4fr) minmax(0, 5.5fr); gap: 26px; }
  .pets { margin-bottom: 16px; }
  .side, .agenda { gap: 20px; }
  .daily { padding: 20px 26px 5px; }
  h2 { font-size: 22px; }
  .nothing { padding: 44px 0; }
}
@media (max-width:799px) {
  .hint { display: none; }
}
@media (max-width:380px) {
  .daily { padding-inline: 12px; }
  .suggestions button { padding: 0 8px; }
}
@media (hover:hover) {
  .pets a:hover { color: var(--color-primary); }
}
</style>
