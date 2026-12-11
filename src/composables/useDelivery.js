import { computed, ref } from 'vue'

const STORAGE_KEY = 'lanchesystem-delivery'

function load() {
       try {
              return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null
       } catch {
              return null
       }
}

/*
 * Estado compartilhado (singleton): qualquer componente que chamar
 * useDelivery() enxerga o mesmo endereço.
 * delivery = { mode: 'delivery' | 'pickup', address, lat, lng, source: 'gps' | 'manual' }
 */
const delivery = ref(load())
const status = ref('idle') // idle | loading | denied | unsupported | error
const message = ref('')

function save(value) {
       delivery.value = value

       try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
       } catch {
              /* armazenamento indisponível: segue só em memória */
       }
}

function getPosition() {
       return new Promise((resolve, reject) => {
              if (!('geolocation' in navigator)) {
                     reject({ code: 'unsupported' })

                     return
              }

              navigator.geolocation.getCurrentPosition(resolve, reject, {
                     enableHighAccuracy: true,
                     timeout: 12000,
                     maximumAge: 60000
              })
       })
}

/* Converte latitude/longitude em endereço (OpenStreetMap / Nominatim) */
async function reverseGeocode(lat, lng) {
       const url =
              'https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1' +
              `&accept-language=pt-BR&lat=${lat}&lon=${lng}`

       const response = await fetch(url)

       if (!response.ok) throw new Error('Falha ao buscar endereço')

       const data = await response.json()
       const a = data.address || {}

       const street = [a.road, a.house_number].filter(Boolean).join(', ')
       const area = a.suburb || a.neighbourhood || a.city_district
       const city = a.city || a.town || a.village || a.municipality

       return [street, area, city].filter(Boolean).join(' - ') || data.display_name || ''
}

/* Pede permissão ao navegador e salva a localização como endereço de entrega */
async function detectLocation() {
       status.value = 'loading'
       message.value = ''

       try {
              const { coords } = await getPosition()
              const { latitude: lat, longitude: lng } = coords

              let address = ''

              try {
                     address = await reverseGeocode(lat, lng)
              } catch {
                     /* sem internet para geocodificar: guarda só as coordenadas */
              }

              save({
                     mode: 'delivery',
                     address: address || 'Localização atual',
                     lat,
                     lng,
                     source: 'gps'
              })

              status.value = 'idle'

              return true
       } catch (error) {
              if (error?.code === 'unsupported') {
                     status.value = 'unsupported'
                     message.value = 'Seu navegador não permite acessar a localização.'
              } else if (error?.code === 1) {
                     status.value = 'denied'
                     message.value =
                            'Você não permitiu o acesso. Libere a localização nas configurações do navegador ou digite o endereço.'
              } else {
                     status.value = 'error'
                     message.value =
                            'Não conseguimos obter sua localização agora. Tente de novo ou digite o endereço.'
              }

              return false
       }
}

function setManualAddress(text) {
       save({
              mode: 'delivery',
              address: text.trim(),
              lat: null,
              lng: null,
              source: 'manual'
       })
}

function setPickup() {
       save({ mode: 'pickup', address: '', lat: null, lng: null, source: 'manual' })
}

const label = computed(() => {
       if (delivery.value?.mode === 'pickup') {
              return { title: 'Retirar na loja', text: 'Você busca seu pedido no balcão' }
       }

       if (delivery.value?.mode === 'delivery') {
              return { title: 'Entregar em', text: delivery.value.address }
       }

       return { title: 'Entrega ou retirada', text: 'Peça para entregar ou retirar' }
})

export function useDelivery() {
       return {
              delivery,
              status,
              message,
              label,
              detectLocation,
              setManualAddress,
              setPickup
       }
}
