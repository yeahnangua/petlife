<script setup>
import { computed, ref } from 'vue'
import { catalogImage } from '../../../src/lib/catalogImage'
import IconSvg from './IconSvg.vue'

const props = defineProps({
  leaders: Object, stock: Array, threshold: Number
})
const selected = ref('products')
const items = computed(() => props.leaders?.[selected.value] || [])
const tabs = { products: '商品', services: '服务' }
</script>

<template>
  <aside>
    <section class="panel ranking">
      <header>
        <h3>本期排行</h3>
        <div role="group" aria-label="排行类型">
          <button v-for="(name, key) in tabs" :key="key" :aria-pressed="selected === key" @click="selected = key">{{ name }}</button>
        </div>
      </header>
      <p v-if="!items.length" class="empty">这段时间没有有效{{ selected === 'products' ? '订单' : '预约' }}</p>
      <RouterLink v-for="(item, index) in items" :key="item.id" :to="{ path: '/' + selected, query: { q: item.id } }">
        <img :src="catalogImage(item.cover_url)" alt="" loading="lazy" />
        <div>
          <strong>{{ item.title }}</strong>
          <small>{{ index + 1 }} 名 · {{ item.units }} {{ selected === 'products' ? '件' : '次' }}{{ item.status === 'inactive' ? ' · 已下架' : '' }}</small>
          <span aria-hidden="true"><i :style="{ width: 100 * item.units / items[0].units + '%' }" /></span>
        </div>
        <IconSvg name="arrow-right" :size="14" />
      </RouterLink>
      <p v-if="items.length">按{{ selected === 'products' ? '商品件数' : '预约次数' }}排序，已排除取消记录。最多显示前 5 名。</p>
    </section>
    <section class="panel inventory">
      <header><h3>当前库存提醒</h3><RouterLink to="/products?stock=waiting">查看到货订阅</RouterLink></header>
      <p v-if="!stock?.length" class="empty">在售商品库存均高于 {{ threshold }} 件</p>
      <RouterLink v-for="item in stock" :key="item.id" :to="{ path: '/products', query: { q: item.id } }">
        <img :src="catalogImage(item.cover_url)" alt="" loading="lazy" />
        <div>
          <strong>{{ item.title }}</strong>
          <small>{{ item.waiting ? item.waiting + ' 人等补货' : '暂无到货订阅' }}</small>
        </div>
        <b :class="{ out: item.sold_out }">{{ item.sold_out ? '缺货' : '余 ' + item.stock + ' 件' }}</b>
      </RouterLink>
      <footer><RouterLink to="/stock-plan">核对补货建议与批量入库 <IconSvg name="arrow-right" :size="14" /></RouterLink></footer>
      <p v-if="stock?.length">优先显示订阅人数多的缺货和低库存商品。</p>
    </section>
  </aside>
</template>

<style scoped>
aside { display: grid; min-width: 0; grid-template-columns: minmax(0,1fr); gap: 16px; align-content: start; }
header, header div, a { display: flex; align-items: center; gap: 9px; }
header { justify-content: space-between; flex-wrap: wrap; margin-bottom: 10px; }
header div { padding: 3px; border-radius: 12px; background: #f0f4ee; gap: 2px; }
button { background: transparent; font-size: 13px; border: 0; border-radius: 9px; padding: 0 11px; min-height: 34px; }
button[aria-pressed=true] { background: white; color: #1a533e; font-weight: 660; box-shadow: 0 1px 4px #12371817; }
a { text-decoration: none; min-height: 40px; }
footer a { color: #194c39; font-weight: 650; }
header a { color: #236044; font-weight: 600; font-size: 13px; }
section > a { padding: 12px 0; }
section > a + a { border-top: 1px solid #edf0e9; }
a div { flex: 1; min-width: 0; overflow-wrap: anywhere; }
strong { font-size: 14px; font-weight: 650; }
small, p { display: block; color: #54685a; font-size: 12px; margin-top: 3px; }
.empty { padding: 17px 14px; font-size: 14px; background: #f6f8f3; border-radius: 14px; }
img { width: 48px; height: 48px; object-fit: cover; border-radius: 12px; background: #f2f4ee; }
b { border-radius: 9px; padding: 5px 9px; font-size: 12px; color: #704311; background: #fff2d5; }
b.out { color: #923826; background: #fce8e1; }
span, i { display: block; width: 100%; border-radius: 4px; height: 5px; background: #edf1eb; }
span { margin-top: 6px; }
i { background: #49835d; }
a:hover strong, header a:hover { color: #225e42; text-decoration: underline; }
@media (min-width: 700px) and (max-width: 1210px) {
  aside { grid-template-columns: repeat(2,minmax(0,1fr)); align-items: start; }
}
</style>
