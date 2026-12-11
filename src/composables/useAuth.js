import { computed, ref } from 'vue'
import api from '../services/api'

const TOKEN_KEY = 'lanchesystem-token'

/* Estado compartilhado: todas as telas enxergam o mesmo cliente */
const token = ref(localStorage.getItem(TOKEN_KEY))
const user = ref(null)
const ready = ref(false)

function applyToken(value) {
       token.value = value

       if (value) {
              localStorage.setItem(TOKEN_KEY, value)
              api.defaults.headers.common.Authorization = `Bearer ${value}`
       } else {
              localStorage.removeItem(TOKEN_KEY)
              delete api.defaults.headers.common.Authorization
       }
}

applyToken(token.value)

function unwrap(response) {
       return response.data?.data || response.data
}

/* Recupera o cliente logado ao abrir o app */
async function loadUser() {
       if (!token.value) {
              ready.value = true
              return
       }

       try {
              user.value = unwrap(await api.get('/me'))
       } catch (error) {
              if (error?.response?.status === 401) {
                     applyToken(null)
                     user.value = null
              }
       } finally {
              ready.value = true
       }
}

async function authenticate(path, payload) {
       const result = unwrap(await api.post(path, payload))

       applyToken(result.token)
       user.value = result.user
}

const register = payload => authenticate('/auth/register', payload)
const login = payload => authenticate('/auth/login', payload)

function logout() {
       applyToken(null)
       user.value = null
}

async function saveAddress(address) {
       user.value = unwrap(await api.put('/me', { address }))
}

export function useAuth() {
       return {
              user,
              ready,
              isLoggedIn: computed(() => Boolean(token.value && user.value)),
              loadUser,
              register,
              login,
              logout,
              saveAddress
       }
}
