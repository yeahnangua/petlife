export const productPets = [
  { value: '', label: '全部' },
  { value: 'cat', label: '猫咪' },
  { value: 'dog', label: '狗狗' },
  { value: 'all', label: '通用' }
]

export const quickEntries = [
  { id: 'food', label: '主粮', icon: 'bowl', tone: 'sage' },
  { id: 'snack', label: '零食', icon: 'bone', tone: 'amber' },
  { id: 'toy', label: '玩具', icon: 'ball', tone: 'coral' },
  { id: 'clean', label: '清洁', icon: 'drop', tone: 'sky' },
  { id: 'bath', label: '洗护', icon: 'bath', tone: 'sage', path: '/service' },
  { id: 'travel', label: '出行', icon: 'location', tone: 'clay' },
  { id: 'photo', label: '拍照找货', icon: 'camera', tone: 'amber', to: '/search' },
  { id: 'coupons', label: '优惠券', icon: 'coupon', tone: 'coral', to: '/coupons' }
]

export const serviceCategories = [
  { id: 'bath', label: '洗护清洁', icon: 'bath', tone: 'sage' },
  { id: 'beauty', label: '精致美容', icon: 'scissor', tone: 'coral' },
  { id: 'health', label: '健康护理', icon: 'leaf', tone: 'amber' },
  { id: 'boarding', label: '短期寄养', icon: 'home', tone: 'clay' }
]
