import { defineStore } from 'pinia'
import {
  addCartItem,
  clearInvalidCartItems,
  deleteCartItem,
  getCart,
  updateCartSelection,
  replaceCartChoice,
  updateCartItem
} from '@/api/user'
import { adaptProduct } from '@/adapters/catalog'
import { getCartSummary } from '@/lib/pricing'

function cartSnapshot(row) {
  return { id: row.id, spec_key: row.specKey, quantity: row.quantity, selected: row.selected }
}

function adaptCartItem(item = {}) {
  return {
    id: item.id,
    productId: item.productId,
    specKey: item.specKey,
    specLabel: item.specLabel,
    quantity: item.quantity,
    selected: Boolean(item.selected),
    valid: Boolean(item.isValid),
    canChangeSpec: Boolean(item.canChangeSpec),
    invalidReason: item.invalidReason || '',
    product: adaptProduct(item.product)
  }
}

export const useCartStore = defineStore('cart', {
  state: () => ({
    items: [],
    hydrated: false,
    read: null,
    write: null,
    loading: false,
    error: '',
    submitting: false
  }),
  getters: {
    summary: (state) => getCartSummary(state.items),
    selectedItems: (state) => state.items.filter((item) => item.valid && item.selected),
    invalidItems: (state) => state.items.filter((item) => !item.valid)
  },
  actions: {
    async fetchCart() {
      const read = this.read = Symbol()
      this.loading = true
      this.error = ''

      try {
        const data = await getCart()
        if (this.read !== read) return
        this.items = (data.list || []).map(adaptCartItem)
        this.hydrated = true
      } catch (error) {
        if (this.read !== read) return
        this.error = error instanceof Error ? error.message : '购物车加载失败'
      } finally {
        if (this.read === read) this.loading = false
      }
    },
    async toggleSelection(id) {
      const item = this.items.find((entry) => entry.id === id)

      if (!item?.valid) {
        return
      }

      if (!this.hydrated) {
        item.selected = !item.selected
        return
      }

      await this.updateItem(id, {
        quantity: item.quantity,
        selected: !item.selected
      })
    },
    async updateQuantity(id, delta) {
      const item = this.items.find((entry) => entry.id === id)

      if (!item?.valid || item.quantity + delta < 1) {
        return
      }

      if (!this.hydrated) {
        item.quantity += delta
        return
      }

      await this.updateItem(id, {
        quantity: item.quantity + delta,
        selected: item.selected
      })
    },
    async setQuantity(id, quantity) {
      const item = this.items.find((entry) => entry.id === id)

      if (!item?.valid || quantity < 1) {
        return
      }

      if (!this.hydrated) {
        item.quantity = quantity
        return
      }

      await this.updateItem(id, {
        quantity,
        selected: item.selected
      })
    },
    async addProduct(product, specLabel, quantity = 1, specKey = specLabel.replaceAll(' · ', '|')) {
      return this.mutate(() => addCartItem({
        product_id: product.id, spec_key: specKey, spec_label: specLabel, quantity
      }), '加入购物车失败')
    },
    async updateItem(id, payload) {
      const item = this.items.find(entry => entry.id === id)
      if (!item) return
      if (!this.hydrated) {
        item.quantity = payload.quantity ?? item.quantity
        item.selected = payload.selected ?? item.selected
        return
      }
      return this.mutate(() => updateCartItem(id, { ...payload, expected: cartSnapshot(item) }), '更新购物车失败')
    },
    async removeItem(id) {
      const item = this.items.find(entry => entry.id === id)
      if (!item) return
      if (!this.hydrated) {
        this.items = this.items.filter(entry => entry.id !== id)
        return
      }
      return this.mutate(() => deleteCartItem(id, cartSnapshot(item)), '移除商品失败')
    },
    async clearInvalidItems() {
      if (!this.hydrated) {
        this.items = this.items.filter(item => item.valid)
        return
      }
      return this.mutate(() => clearInvalidCartItems(this.invalidItems.map(cartSnapshot)), '清理失效商品失败')
    },
    async selectAll(selected) {
      const expected = this.items.filter(row => row.valid).map(cartSnapshot)
      return this.mutate(() => updateCartSelection({ selected, expected }), '勾选失败')
    },
    async changeSpec(item, options, quantity, merge) {
      return this.mutate(() => replaceCartChoice(item.id, {
        expected: cartSnapshot(item), merge: merge ? cartSnapshot(merge) : null,
        spec_key: options.join('|') || '默认规格', spec_label: options.join(' · ') || '默认规格', quantity
      }), '更改规格失败')
    },
    async mutate(save, fallback) {
      if (this.submitting) throw new Error('正在更新购物车，请稍候')
      const write = this.write = Symbol()
      this.submitting = true
      this.error = ''
      try {
        const data = await save()
        if (this.write !== write) return
        if (Array.isArray(data?.list)) {
          this.read = null
          this.loading = false
          this.items = data.list.map(adaptCartItem)
          this.hydrated = true
        } else {
          await this.fetchCart()
        }
      } catch (error) {
        if (this.write === write) this.error = error instanceof Error ? error.message : fallback
        throw error
      } finally {
        if (this.write === write) this.submitting = false
      }
    }
  }
})
