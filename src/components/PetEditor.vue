<script setup>
import { computed, reactive, ref, watch } from 'vue'
import BottomSheet from './BottomSheet.vue'
import FormField from './FormField.vue'
import ImageUploadField from './ImageUploadField.vue'
import { useProfileStore } from '@/stores/profile'
import { buildStoreDates } from '@/lib/storeTime'
import { petBreeds } from '@/content/pets'

const props = defineProps({
  pet: Object,
  allowedType: { type: String, default: 'all' },
  booking: Boolean
})
const emit = defineEmits(['close', 'saved', 'reload'])
const profile = useProfileStore()
const type = props.pet?.type || (props.allowedType === 'all' ? profile.activePetType : props.allowedType)
const colors = ['#D97757', '#B58463', '#8AA3B4', '#6A8572', '#D4A44C', '#C26553']
const today = buildStoreDates(1)[0].date
const form = reactive({
  name: '', type, breed: '其他', gender: '', weight: '', birthday: '', avatar: '',
  color: type === 'dog' ? colors[1] : colors[0], neutered: false,
  ...props.pet,
  allergies: (props.pet?.allergies || []).join('、'),
  preferences: (props.pet?.preferences || []).join('、')
})
const breeds = computed(() => [...new Set([form.breed, ...petBreeds[form.type]])])
watch(() => form.type, () => {
  form.breed = '其他'
  if (['/images/avatars/cat.svg', '/images/avatars/dog.svg'].includes(form.avatar)) form.avatar = ''
})
const uploading = ref(false)
const error = ref('')
const stale = ref(false)
const busy = computed(() => uploading.value || profile.saving)
const ready = computed(() => form.name.trim() && form.gender && Number(form.weight) > 0 &&
  form.birthday <= today && !busy.value && !stale.value)

function asList(text) {
  return [...new Set(text.split(/[、,，]/).map(item => item.trim()).filter(Boolean))]
}

async function save() {
  if (!ready.value) return
  error.value = ''
  try {
    const pet = await profile.savePet({
      ...form, name: form.name.trim(), avatar: form.avatar || '/images/avatars/' + form.type + '.svg',
      allergies: asList(form.allergies), preferences: asList(form.preferences)
    })
    emit('saved', pet)
  } catch (reason) {
    stale.value = [404, 409].includes(reason.status)
    error.value = reason.message || '保存档案失败，请重试'
  }
}
</script>

<template>
  <BottomSheet open :title="pet ? '编辑档案' : '新增宠物'" @close="!busy && emit('close')">
    <form @submit.prevent="save">
      <fieldset :disabled="profile.saving">
        <FormField label="宠物昵称" required>
          <input v-model="form.name" placeholder="比如橘子、Mocha" required maxlength="40" />
        </FormField>
        <div class="pair">
          <FormField label="宠物类型" required>
            <select v-model="form.type" :disabled="allowedType !== 'all'">
              <option value="cat">猫咪</option><option value="dog">狗狗</option>
            </select>
          </FormField>
          <FormField label="宠物性别" required>
            <select v-model="form.gender" required>
              <option disabled value="">请选择</option>
              <option value="male">男孩子</option><option value="female">女孩子</option>
            </select>
          </FormField>
          <FormField label="品种">
            <select v-model="form.breed">
              <option v-for="breed in breeds" :key="breed">{{ breed }}</option>
            </select>
          </FormField>
          <FormField label="体重 (kg)" required>
            <input v-model="form.weight" type="number" min="0" step="any" inputmode="decimal" placeholder="5.2" required />
          </FormField>
        </div>
        <FormField label="生日" :error="form.birthday > today ? '生日不能晚于今天' : ''">
          <input v-model="form.birthday" type="date" :max="today" />
        </FormField>
        <label class="fixed"><input v-model="form.neutered" type="checkbox" />已绝育</label>
        <details :open="!!pet">
          <summary>头像、毛色与日常偏好</summary>
          <div class="extra">
            <ImageUploadField v-model="form.avatar" label="宠物头像" hint="可用默认图" @busy="uploading = $event" />
            <div class="colors" role="group" aria-label="毛色标记">
              <button v-for="color in colors" :key="color" type="button" :style="{ background: color }"
                :aria-label="'选择颜色 ' + color" :aria-pressed="form.color === color" @click="form.color = color" />
            </div>
            <FormField label="过敏信息" hint="多项用顿号或逗号分隔">
              <input v-model="form.allergies" maxlength="240" placeholder="牛肉、鸡蛋" />
            </FormField>
            <FormField label="服务偏好" hint="多项用顿号或逗号分隔">
              <input v-model="form.preferences" maxlength="240" placeholder="洗护清洁、美容造型" />
            </FormField>
          </div>
        </details>
      </fieldset>
      <p v-if="error" role="alert">{{ error }}</p>
      <button v-if="stale" type="button" class="button-secondary" @click="emit('reload')">放弃修改并刷新档案</button>
      <button v-else type="submit" class="button-primary" :disabled="!ready">
        {{ uploading ? '上传中…' : profile.saving ? '保存中…' : booking ? '保存并继续预约' : pet ? '保存修改' : '创建档案' }}
      </button>
    </form>
  </BottomSheet>
</template>

<style scoped>
form, fieldset, .pair, .extra { display: grid; gap: 14px; padding: 2px; border: none; margin: 0; min-width: 0; }
.pair { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 0; }
.pair > label, input, select { min-width: 0; max-width: 100%; }
.fixed, summary { cursor: pointer; font-weight: 600; font-size: 14px; min-height: 40px; line-height: 40px; }
.fixed { display: flex; gap: 8px; align-items: center; }
.fixed input { width: 19px; height: 19px; accent-color: var(--color-primary-deep); }
details { border-block: 1px solid var(--color-border); padding: 4px 0; }
.extra { padding-block: 8px 14px; }
.colors { display: flex; flex-wrap: wrap; gap: 10px; }
.colors button { width: 32px; height: 32px; border-radius: 50%; }
.colors [aria-pressed=true] { box-shadow: 0 0 0 2px white, 0 0 0 4px var(--color-primary-deep); }
[role=alert] { color: var(--color-danger); }
</style>
