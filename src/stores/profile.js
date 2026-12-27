import { defineStore } from 'pinia'
import {
  createPet as createPetRequest,
  deletePet as deletePetRequest,
  getPets,
  getProfile,
  setPreferredPet,
  updatePet as updatePetRequest,
  updateProfile as updateProfileRequest
} from '@/api/user'
import { adaptPet, adaptProfile } from '@/adapters/profile'

function serializeProfilePayload(payload = {}) {
  return {
    revision: payload.revision,
    nickname: String(payload.nickname ?? '').trim(),
    phone: String(payload.phone ?? '').trim(),
    avatar_url: String(payload.avatar || payload.avatar_url || '').trim()
  }
}

function serializePetPayload(payload = {}) {
  return {
    revision: payload.revision,
    name: payload.name,
    type: payload.type,
    breed: payload.breed,
    gender: payload.gender,
    birthday: payload.birthday,
    weight: Number(payload.weight),
    neutered: Boolean(payload.neutered),
    allergies: payload.allergies || [],
    preferences: payload.preferences || [],
    avatar_url: payload.avatar || payload.avatar_url || '',
    color: payload.color || (payload.type === 'dog' ? '#B58463' : '#D97757')
  }
}

// A symbol cannot match a request from a previous login, even after $reset.
async function commitChange(store, resource, request, apply) {
  if (store.saving) throw new Error('正在保存，请稍候')
  const token = store.write = Symbol()
  const read = resource + 'Read'
  store[read] = null
  store.saveError = ''
  try {
    const data = await request()
    if (token !== store.write) throw new Error('登录状态已变化，请刷新后再试')
    store[read] = null
    store[resource + 'Error'] = ''
    return apply(data)
  } catch (error) {
    if (token === store.write) store.saveError = error.message || '保存失败'
    throw error
  } finally {
    if (token === store.write) store.write = null
  }
}

export const useProfileStore = defineStore('profile', {
  state: () => ({
    profile: null,
    pets: [],
    activePetType: 'cat',
    selectedPetId: null,
    preferredPetId: null,
    profileRead: null,
    petsRead: null,
    write: null,
    profileError: '',
    petsError: '',
    saveError: ''
  }),
  getters: {
    profileLoading: state => !!state.profileRead,
    petsLoading: state => !!state.petsRead,
    saving: state => !!state.write,
    hasPets: state => state.pets.length > 0,
    filteredPets: state => state.pets.filter(pet => pet.type === state.activePetType),
    selectedPet: state => state.pets.find(pet => pet.id === state.selectedPetId) ?? null
  },
  actions: {
    setPetType(value) { this.activePetType = value },
    setSelectedPet(id) { this.selectedPetId = id },
    applyPreference(pet) {
      this.preferredPetId = pet?.id ?? null
      if (pet) {
        this.selectedPetId = pet.id
        this.activePetType = pet.type
      }
    },
    async fetchProfile() {
      const token = this.profileRead = Symbol()
      this.profileError = ''
      try {
        const data = await getProfile()
        if (this.profileRead === token) this.profile = adaptProfile(data.profile)
      } catch (error) {
        if (this.profileRead === token) this.profileError = error.message || '个人资料加载失败'
      } finally {
        if (this.profileRead === token) this.profileRead = null
      }
    },
    updateProfile(payload) {
      return commitChange(this, 'profile', () => updateProfileRequest(serializeProfilePayload(payload)), data => {
        this.profile = adaptProfile(data.profile)
        return this.profile
      })
    },
    async fetchPets() {
      const token = this.petsRead = Symbol()
      this.petsError = ''
      try {
        const data = await getPets()
        if (token !== this.petsRead) return
        this.pets = (data.list || []).map(adaptPet)
        const preferred = this.pets.find(p => p.id === data.preferred_pet?.id)
        if (this.preferredPetId !== (preferred?.id ?? null)) this.applyPreference(preferred)
        if (!this.pets.some(pet => pet.id === this.selectedPetId)) {
          this.selectedPetId = this.preferredPetId ?? this.pets[0]?.id ?? null
        }
      } catch (error) {
        if (token === this.petsRead) this.petsError = error.message || '宠物档案加载失败'
      } finally {
        if (token === this.petsRead) this.petsRead = null
      }
    },
    preferPet(id) {
      return commitChange(this, 'pets', () => setPreferredPet(id, this.preferredPetId), data => {
        this.applyPreference(data.preferred_pet)
      })
    },
    createPet(payload) {
      return commitChange(this, 'pets', () => createPetRequest(serializePetPayload(payload)), data => {
        const pet = adaptPet(data.item)
        this.pets = [pet, ...this.pets.filter(p => p.id !== pet.id)]
        this.selectedPetId = pet.id
        return pet
      })
    },
    updatePet(id, payload) {
      return commitChange(this, 'pets', () => updatePetRequest(id, serializePetPayload(payload)), data => {
        const pet = adaptPet(data.item)
        const index = this.pets.findIndex(p => p.id === id)
        if (index < 0) this.pets.unshift(pet)
        else this.pets.splice(index, 1, pet)
        if (!this.selectedPetId) this.selectedPetId = pet.id
        if (this.preferredPetId === pet.id) this.activePetType = pet.type
        return pet
      })
    },
    deletePet(id, revision) {
      return commitChange(this, 'pets', () => deletePetRequest(id, revision), () => {
        this.pets = this.pets.filter(p => p.id !== id)
        if (this.preferredPetId === id) this.preferredPetId = null
        if (this.selectedPetId === id) this.selectedPetId = this.preferredPetId ?? this.pets[0]?.id ?? null
      })
    },
    savePet(payload) {
      return payload.id ? this.updatePet(payload.id, payload) : this.createPet(payload)
    }
  }
})
