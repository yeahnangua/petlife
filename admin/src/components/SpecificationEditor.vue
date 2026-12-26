<script setup>
import { computed, nextTick, ref } from 'vue'
import { readSpecifications } from '@/utils/specifications'

const text = defineModel({ type: String, required: true })
const parsed = computed(() => readSpecifications(text.value))
const raw = ref(false)
const editor = ref(null)
const combinations = computed(() => {
  const normalized = parsed.value.normalized
  if (!normalized?.length) return ''
  const total = normalized.reduce((count, item) => count * item.options.length, 1)
  return Number.isSafeInteger(total) ? total.toLocaleString('zh-CN') + ' 种组合' : '多种组合'
})

async function update(change, target) {
  const groups = JSON.parse(text.value)
  change(groups)
  text.value = JSON.stringify(groups, null, 2)
  if (target) {
    await nextTick()
    editor.value?.querySelector(target)?.focus()
  }
}
</script>

<template>
  <section ref="editor" class="specs" aria-label="商品规格">
    <div class="specs__head">
      <strong>商品规格 <small>{{ combinations }}</small></strong>
      <button type="button" :disabled="!parsed.groups" @click="raw = !raw">{{ raw || !parsed.groups ? '可视化编辑' : '编辑 JSON' }}</button>
      <slot />
    </div>
    <textarea v-show="raw || !parsed.groups" v-model="text" aria-label="规格 JSON" data-test="product-specs"
      :aria-invalid="!!parsed.error" spellcheck="false" rows="8" />
    <template v-if="!raw && parsed.groups">
      <p v-if="!parsed.groups.length">单一款式可以留空。添加重量、口味等规格后，顾客下单时可以选择。</p>
      <div v-for="(item, i) of parsed.groups" :key="i" class="specs__group">
        <div class="specs__line">
          <input :value="item.group" placeholder="规格名，如重量" :aria-label="`第 ${i + 1} 组规格名`"
            @input="update(groups => groups[i].group = $event.target.value)" />
          <button type="button" class="remove" :aria-label="`移除第 ${i + 1} 组规格`"
            @click="update(groups => groups.splice(i, 1), '.add-group')">移除组</button>
        </div>
        <div :id="'options-' + i" class="specs__options">
          <div v-for="(value, j) of item.options" :key="j" class="specs__line">
            <input :value="value" placeholder="如 1.5kg" :aria-label="`第 ${i + 1} 组第 ${j + 1} 个选项`"
              @input="update(groups => groups[i].options[j] = $event.target.value)" />
            <button type="button" class="remove" :aria-label="`移除第 ${i + 1} 组第 ${j + 1} 个选项`"
              @click="update(groups => groups[i].options.splice(j, 1), '#more-' + i)">移除</button>
          </div>
          <button :id="'more-' + i" type="button" :aria-label="`第 ${i + 1} 组添加选项`"
            @click="update(groups => groups[i].options.push(''), '#options-' + i + ' .specs__line:last-of-type input')">＋ 添加选项</button>
        </div>
      </div>
      <button type="button" class="add-group" @click="update(groups => groups.push({ group: '', options: [''] }), '.specs__group:last-of-type input')">＋ 添加规格组</button>
    </template>
    <p v-if="parsed.error" class="invalid" role="status">{{ parsed.error }}</p>
    <p v-else-if="combinations">所有规格共用商品的价格和库存。</p>
  </section>
</template>

<style scoped>
.specs, .specs__group { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
.specs__head, .specs__line { display: flex; gap: 8px; align-items: center; }
.specs__head { flex-wrap: wrap; }
.specs__head strong { margin-right: auto; }
.specs__group { border: 1px solid #dbe5dc; padding: 12px; background: #f6f9f5; border-radius: 14px; }
.specs__options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 10px; }
.specs__line input { min-width: 0; flex: 1; }
button { flex: none; border: 0; background: #e5eee6; color: #214c36; font-weight: 600; border-radius: 10px; padding: 8px 12px; min-height: 40px; }
.remove { color: #8b3725; padding-inline: 6px; background: transparent; }
.add-group { border: 1px dashed #7e9b86; background: white; }
button:hover { filter: brightness(.95); }
textarea { font-family: ui-monospace, monospace; }
p, small { color: #53685e; font-size: 13px; font-weight: normal; overflow-wrap: anywhere; }
.invalid { color: #9b3726; }
</style>
