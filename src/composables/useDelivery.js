
import { computed, ref } from 'vue'
import api from '../services/api'

const STORAGE_KEY = 'lanchesystem-delivery'

function load() {
       try {
              return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null
       } catch {
              return null
       }
}

const delivery = ref(load())

const zones = ref([])
const zonesLoading = ref(false)
const zonesError = ref('')

const status = ref('idle')
const message = ref('')

function save(value) {
       delivery.value = value

       try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
       } catch {
              // Continua funcionando em memória.
       }
}

function validCoordinates(lat, lng) {
       const latitude = Number(lat)
       const longitude = Number(lng)

       return (
              Number.isFinite(latitude) &&
              Number.isFinite(longitude) &&
              latitude >= -90 &&
              latitude <= 90 &&
              longitude >= -180 &&
              longitude <= 180
       )
}

/*
 * Busca as regiões cadastradas no administrativo.
 * A API pública retorna somente regiões ativas.
 */
async function loadDeliveryZones() {
       zonesLoading.value = true
       zonesError.value = ''

       try {
              const { data } = await api.get('/delivery-zones/public')

              zones.value = Array.isArray(data.data)
                     ? data.data
                     : []

              if (delivery.value?.deliveryZoneId) {
                     const selected = zones.value.find(
                            zone => zone.id === delivery.value.deliveryZoneId
                     )

                     if (selected) {
                            save({
                                   ...delivery.value,
                                   deliveryZoneName: selected.name,
                                   deliveryFee: Number(selected.fee || 0),
                                   district: selected.neighborhood,
                                   city: selected.city
                            })
                     } else {
                            save({
                                   ...delivery.value,
                                   deliveryZoneId: null,
                                   deliveryZoneName: '',
                                   deliveryFee: 0
                            })
                     }
              }

              return zones.value
       } catch (error) {
              console.error('Erro ao carregar regiões de entrega:', error)

              zonesError.value =
                     error?.response?.data?.message ||
                     'Não foi possível carregar as regiões de entrega.'

              return []
       } finally {
              zonesLoading.value = false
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

/*
 * Converte coordenadas em dados de endereço.
 */
async function reverseGeocode(lat, lng) {
       const url =
              'https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1' +
              `&accept-language=pt-BR&lat=${lat}&lon=${lng}`

       const response = await fetch(url)

       if (!response.ok) {
              throw new Error('Falha ao buscar endereço.')
       }

       const data = await response.json()
       const address = data.address || {}

       return {
              street:
                     address.road ||
                     address.pedestrian ||
                     address.residential ||
                     '',

              number: address.house_number || '',

              district:
                     address.suburb ||
                     address.neighbourhood ||
                     address.city_district ||
                     '',

              city:
                     address.city ||
                     address.town ||
                     address.village ||
                     address.municipality ||
                     '',

              state: 'CE',

              zipCode: address.postcode || '',

              formattedAddress: data.display_name || ''
       }
}

/*
 * Obtém a localização GPS e preenche os dados encontrados.
 */
async function detectLocation() {
       status.value = 'loading'
       message.value = ''

       try {
              const position = await getPosition()

              const lat = position.coords.latitude
              const lng = position.coords.longitude

              let address = {
                     street: '',
                     number: '',
                     district: '',
                     city: '',
                     state: 'CE',
                     zipCode: '',
                     formattedAddress: ''
              }

              try {
                     address = await reverseGeocode(lat, lng)
              } catch (error) {
                     console.error('Erro ao identificar endereço:', error)
              }

              save({
                     ...delivery.value,
                     mode: 'delivery',
                     ...address,
                     address: address.formattedAddress || 'Localização atual',
                     lat,
                     lng,
                     source: 'gps',
                     deliveryZoneId: null,
                     deliveryZoneName: '',
                     deliveryFee: 0
              })

              status.value = 'idle'

              return true
       } catch (error) {
              if (error?.code === 'unsupported') {
                     status.value = 'unsupported'
                     message.value =
                            'Seu navegador não permite acessar a localização.'
              } else if (error?.code === 1) {
                     status.value = 'denied'
                     message.value =
                            'Você não permitiu o acesso à localização. Digite seu endereço manualmente.'
              } else {
                     status.value = 'error'
                     message.value =
                            'Não conseguimos obter sua localização agora. Tente novamente ou digite o endereço.'
              }

              return false
       }
}

/*
 * Salva endereço e região selecionada.
 *
 * Coordenadas só são aceitas quando vierem explicitamente
 * do formulário e forem válidas.
 *
 * Não reutiliza coordenadas antigas automaticamente,
 * evitando associar um endereço novo a um GPS anterior.
 */
function setDeliveryAddress(addressData) {
       const zone = zones.value.find(
              item => item.id === addressData.deliveryZoneId
       )

       if (!zone) {
              throw new Error('Selecione uma região de entrega válida.')
       }

       const street = String(addressData.street || '').trim()
       const number = String(addressData.number || '').trim()

       if (!street || !number) {
              throw new Error('Informe a rua e o número do endereço.')
       }

       const address = [
              street,
              number,
              addressData.complement,
              zone.neighborhood,
              zone.city
       ].filter(Boolean).join(', ')

       const coordinatesAreValid =
              addressData.source === 'gps' &&
              validCoordinates(addressData.lat, addressData.lng)

       save({
              mode: 'delivery',

              street,
              number,
              complement: String(addressData.complement || '').trim(),

              district: zone.neighborhood,
              city: zone.city,
              state: String(addressData.state || 'CE').trim().toUpperCase(),
              zipCode: String(addressData.zipCode || '').trim(),
              reference: String(addressData.reference || '').trim(),

              address,

              lat: coordinatesAreValid ? Number(addressData.lat) : null,
              lng: coordinatesAreValid ? Number(addressData.lng) : null,

              source: coordinatesAreValid ? 'gps' : 'manual',

              deliveryZoneId: zone.id,
              deliveryZoneName: zone.name,
              deliveryFee: Number(zone.fee || 0)
       })
}

/*
 * Mantido para compatibilidade com chamadas antigas.
 */
function setManualAddress(text) {
       save({
              mode: 'delivery',
              address: String(text || '').trim(),
              street: String(text || '').trim(),
              number: '',
              complement: '',
              district: '',
              city: '',
              state: 'CE',
              zipCode: '',
              reference: '',
              lat: null,
              lng: null,
              source: 'manual',
              deliveryZoneId: null,
              deliveryZoneName: '',
              deliveryFee: 0
       })
}

function setPickup() {
       save({
              mode: 'pickup',
              address: '',
              street: '',
              number: '',
              complement: '',
              district: '',
              city: '',
              state: 'CE',
              zipCode: '',
              reference: '',
              lat: null,
              lng: null,
              source: 'manual',
              deliveryZoneId: null,
              deliveryZoneName: '',
              deliveryFee: 0
       })
}

const deliveryZoneId = computed(
       () => delivery.value?.deliveryZoneId || ''
)

const deliveryFee = computed(
       () => Number(delivery.value?.deliveryFee || 0)
)

const label = computed(() => {
       if (delivery.value?.mode === 'pickup') {
              return {
                     title: 'Retirar na loja',
                     text: 'Você busca seu pedido no balcão'
              }
       }

       if (delivery.value?.mode === 'delivery') {
              return {
                     title: 'Entregar em',
                     text: delivery.value.address || 'Endereço não informado'
              }
       }

       return {
              title: 'Entrega ou retirada',
              text: 'Peça para entregar ou retirar'
       }
})

export function useDelivery() {
       return {
              delivery,
              zones,
              zonesLoading,
              zonesError,
              status,
              message,
              label,
              deliveryZoneId,
              deliveryFee,
              loadDeliveryZones,
              detectLocation,
              setDeliveryAddress,
              setManualAddress,
              setPickup
       }
}
