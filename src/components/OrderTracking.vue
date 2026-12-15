<script setup>
import {
       computed,
       nextTick,
       onBeforeUnmount,
       onMounted,
       ref,
       watch
} from 'vue'

import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

import { useOrderTracking } from '../composables/useOrderTracking'
import { useOrderPush } from '../composables/useOrderPush'

const props = defineProps({
       orderId: {
              type: [String, Number],
              default: ''
       },

       trackingToken: {
              type: String,
              default: ''
       },

       dark: Boolean,

       storeWhatsapp: {
              type: String,
              default: ''
       }
})

const emit = defineEmits(['close'])

/* =====================================================
   ACOMPANHAMENTO
===================================================== */

const trackingCredential = computed(() => {
       if (props.trackingToken) return props.trackingToken

       if (String(props.orderId) === 'demo') return 'demo'

       return localStorage.getItem(
              'lanchesystem-active-order-token'
       ) || ''
})

const {
       order,
       loading,
       error,
       start
} = useOrderTracking(trackingCredential)

const {
       supported: pushSupported,
       permission: pushPermission,
       enabled: pushEnabled,
       loading: pushLoading,
       error: pushError,
       enable: enablePush,
       disable: disablePush
} = useOrderPush({
       token: trackingCredential,
       order
})

const detailsOpen = ref(false)
const mapEl = ref(null)

/* Relógio */
const now = ref(Date.now())
let clock = null

/* =====================================================
   FORMATAÇÃO
===================================================== */

function formatPrice(value) {
       return Number(value || 0).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
       })
}

function formatTime(value) {
       if (!value) return ''

       const date = new Date(value)

       if (Number.isNaN(date.getTime())) return ''

       return date.toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit'
       })
}

function whatsappLink(phone, message = '') {
       let digits = String(phone || '').replace(/\D/g, '')

       if (!digits) return ''

       if (digits.length <= 11) {
              digits = `55${digits}`
       }

       return `https://wa.me/${digits}${message
              ? `?text=${encodeURIComponent(message)}`
              : ''
              }`
}

/* =====================================================
   STATUS DO PEDIDO
===================================================== */

const STEPS = [
       {
              key: 'confirmed',
              label: 'Pedido confirmado',
              at: 'confirmedAt',
              icon: 'receipt_long'
       },
       {
              key: 'preparing',
              label: 'Preparando seu pedido',
              at: 'preparingAt',
              icon: 'restaurant'
       },
       {
              key: 'ready',
              label: 'Pedido pronto',
              at: 'readyAt',
              icon: 'check_circle'
       },
       {
              key: 'on_the_way',
              label: 'A caminho',
              at: 'onTheWayAt',
              icon: 'two_wheeler'
       },
       {
              key: 'delivered',
              label: 'Entregue',
              at: 'deliveredAt',
              icon: 'home'
       }
]

const status = computed(() => order.value?.status || 'pending')

const isCanceled = computed(() => status.value === 'canceled')

const isDelivered = computed(() => status.value === 'delivered')

const isActive = computed(() =>
       !isCanceled.value && !isDelivered.value
)

const isDelivery = computed(() =>
       order.value?.fulfillment === 'DELIVERY'
)

const isPickup = computed(() =>
       order.value?.fulfillment === 'PICKUP'
)

const statusIndex = computed(() =>
       STEPS.findIndex(step => step.key === status.value)
)

const steps = computed(() => {
       const availableSteps = STEPS.filter(step => {
              return isDelivery.value ||
                     step.key !== 'on_the_way'
       })

       const currentIndex = availableSteps.findIndex(
              step => step.key === status.value
       )

       return availableSteps.map((step, index) => {
              let state = 'pending'

              if (isCanceled.value) {
                     state = 'pending'
              } else if (isDelivered.value) {
                     state = 'done'
              } else if (currentIndex >= 0) {
                     if (index < currentIndex) {
                            state = 'done'
                     } else if (index === currentIndex) {
                            state = 'current'
                     }
              }

              return {
                     ...step,
                     state,
                     time: formatTime(
                            order.value?.timeline?.[step.at]
                     )
              }
       })
})

/* =====================================================
   MENSAGENS DO STATUS
===================================================== */

const headline = computed(() => {
       switch (status.value) {
              case 'pending':
                     return {
                            title: 'Pedido recebido!',
                            text: 'Estamos aguardando a confirmação da loja.'
                     }

              case 'confirmed':
                     return {
                            title: 'Pedido confirmado! ',
                            text: 'A loja recebeu seu pedido e já vai começar a preparar.'
                     }

              case 'preparing':
                     return {
                            title: 'Preparando! ',
                            text: 'Seu pedido está sendo feito com todo o cuidado.'
                     }

              case 'ready':
                     return {
                            title: 'Pedido pronto!',
                            text: isDelivery.value
                                   ? 'Seu pedido está pronto e aguardando a saída para entrega.'
                                   : 'Seu pedido está pronto! Pode vir retirar.'
                     }

              case 'on_the_way':
                     return {
                            title: 'A caminho!',
                            text: 'Seu pedido saiu para entrega.'
                     }

              case 'delivered':
                     return {
                            title: 'Entregue!',
                            text: 'Bom apetite! Esperamos que você goste.'
                     }

              case 'canceled':
                     return {
                            title: 'Pedido cancelado',
                            text: 'Se precisar, fale com a loja pelo botão Ajuda.'
                     }

              default:
                     return {
                            title: 'Carregando...',
                            text: 'Estamos buscando as informações do seu pedido.'
                     }
       }
})

const heroIcon = computed(() => {
       const icons = {
              pending: 'schedule',
              confirmed: 'receipt_long',
              preparing: 'restaurant',
              ready: 'check_circle',
              on_the_way: 'two_wheeler',
              delivered: 'celebration',
              canceled: 'cancel'
       }

       return icons[status.value] || 'receipt_long'
})

/* =====================================================
   PREVISÃO
===================================================== */

const etaMinutes = computed(() => {
       if (!order.value?.estimatedArrival) return null

       const diff =
              new Date(order.value.estimatedArrival).getTime() -
              now.value

       if (!Number.isFinite(diff)) return null

       return Math.max(0, Math.ceil(diff / 60000))
})

const arrivalTime = computed(() =>
       formatTime(order.value?.estimatedArrival)
)

/* =====================================================
   CONTATO COM A LOJA
===================================================== */

const storeName = computed(() =>
       order.value?.store?.name || 'LancheSystem'
)

const helpMessage = computed(() =>
       `Olá! Preciso de ajuda com o pedido ${order.value?.code ||
       order.value?.orderNumber ||
       order.value?.id ||
       props.orderId
       }.`
)

const chatHref = computed(() =>
       whatsappLink(props.storeWhatsapp, helpMessage.value)
)

function openHelp() {
       if (!chatHref.value) return

       window.open(
              chatHref.value,
              '_blank',
              'noopener,noreferrer'
       )
}

/* =====================================================
   DETALHES DO PEDIDO
===================================================== */

const itemsCount = computed(() =>
       (order.value?.items || []).reduce(
              (total, item) => total + Number(item.quantity || 1),
              0
       )
)

function addonText(addon) {
       if (typeof addon === 'string') return addon

       return `${addon.quantity || 1}x ${addon.name}`
}

/* =====================================================
   MAPA - ROTA FIXA
   Loja -> Cliente

   Não existe rastreamento GPS do entregador.
===================================================== */

const STORE_LOCATION = {
       lat: -3.8546111,
       lng: -38.4575278
}

const TILES = {
       light: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
       dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
}

let map = null
let tiles = null
let storeMarker = null
let destinationMarker = null
let routeLine = null
let fitted = false

const hasValidCoordinates = computed(() => {
       const destination = order.value?.destination

       if (!destination) return false

       const lat = Number(destination.lat)
       const lng = Number(destination.lng)

       return (
              Number.isFinite(lat) &&
              Number.isFinite(lng) &&
              lat >= -90 &&
              lat <= 90 &&
              lng >= -180 &&
              lng <= 180 &&
              !(lat === 0 && lng === 0)
       )
})

const showMap = computed(() =>
       isDelivery.value &&
       hasValidCoordinates.value
)

const mapUnavailableMessage = computed(() => {
       if (isPickup.value) {
              return 'Seu pedido será retirado na loja.'
       }

       if (!isDelivery.value) {
              return ''
       }

       return 'O mapa estará disponível quando as coordenadas do endereço forem cadastradas.'
})

function pin(kind, icon) {
       return L.divIcon({
              className: '',
              html: `
                     <div class="map-pin ${kind}">
                            <span class="material-symbols-rounded filled">
                                   ${icon}
                            </span>
                     </div>
              `,
              iconSize: [42, 42],
              iconAnchor: [21, 21]
       })
}

function destroyMap() {
       if (map) {
              map.remove()
       }

       map = null
       tiles = null
       storeMarker = null
       destinationMarker = null
       routeLine = null
       fitted = false
}

function ensureMap() {
       if (map || !mapEl.value || !showMap.value) return

       const destination = order.value.destination

       const from = [
              STORE_LOCATION.lat,
              STORE_LOCATION.lng
       ]

       const to = [
              Number(destination.lat),
              Number(destination.lng)
       ]

       const accent =
              getComputedStyle(mapEl.value)
                     .getPropertyValue('--accent')
                     .trim() || '#D6175E'

       map = L.map(mapEl.value, {
              zoomControl: false,
              scrollWheelZoom: false
       })

       map.attributionControl.setPrefix(false)

       tiles = L.tileLayer(
              props.dark ? TILES.dark : TILES.light,
              {
                     maxZoom: 19,
                     subdomains: 'abcd',
                     attribution: '© OpenStreetMap · © CARTO'
              }
       ).addTo(map)

       storeMarker = L.marker(from, {
              icon: pin('store', 'storefront'),
              keyboard: false
       }).addTo(map)

       destinationMarker = L.marker(to, {
              icon: pin('dest', 'home'),
              keyboard: false
       }).addTo(map)

       routeLine = L.polyline(
              [from, to],
              {
                     color: accent,
                     weight: 5,
                     opacity: 0.85,
                     lineCap: 'round',
                     lineJoin: 'round'
              }
       ).addTo(map)

       map.fitBounds(
              L.latLngBounds([from, to]),
              {
                     padding: [55, 55],
                     maxZoom: 16
              }
       )

       fitted = true

       setTimeout(() => {
              map?.invalidateSize()
       }, 150)
}

function recenter() {
       if (!map || !showMap.value) return

       const destination = order.value.destination

       const points = [
              [
                     STORE_LOCATION.lat,
                     STORE_LOCATION.lng
              ],
              [
                     Number(destination.lat),
                     Number(destination.lng)
              ]
       ]

       map.fitBounds(
              L.latLngBounds(points),
              {
                     padding: [55, 55],
                     maxZoom: 16
              }
       )
}

function updateMap() {
       if (!showMap.value || !mapEl.value) {
              destroyMap()
              return
       }

       ensureMap()

       if (!map) return

       const destination = order.value.destination

       const from = [
              STORE_LOCATION.lat,
              STORE_LOCATION.lng
       ]

       const to = [
              Number(destination.lat),
              Number(destination.lng)
       ]

       storeMarker?.setLatLng(from)
       destinationMarker?.setLatLng(to)

       routeLine?.setLatLngs([from, to])

       if (!fitted) {
              recenter()
              fitted = true
       }
}

/* Atualiza o mapa quando o pedido mudar */
watch(
       () => [
              order.value?.fulfillment,
              order.value?.destination?.lat,
              order.value?.destination?.lng
       ],
       async () => {
              await nextTick()
              updateMap()
       }
)

/* Atualiza o tema */
watch(
       () => props.dark,
       isDark => {
              tiles?.setUrl(
                     isDark ? TILES.dark : TILES.light
              )
       }
)

/* =====================================================
   CICLO DE VIDA
===================================================== */

onMounted(async () => {
       start()

       clock = setInterval(() => {
              now.value = Date.now()
       }, 1000)

       await nextTick()
       updateMap()
})

onBeforeUnmount(() => {
       clearInterval(clock)
       destroyMap()
})
</script>

<template>
       <div class="tracking" role="dialog" aria-label="Acompanhar pedido">
              <div class="tracking-inner">

                     <!-- CABEÇALHO -->
                     <header class="tracking-header">
                            <button class="icon-button" type="button" @click="emit('close')" aria-label="Voltar">
                                   <span class="material-symbols-rounded">
                                          arrow_back
                                   </span>
                            </button>

                            <strong>
                                   Pedido {{ order?.code || order?.id || orderId }}
                            </strong>

                            <button class="help-button" type="button" @click="openHelp">
                                   Ajuda
                            </button>
                     </header>

                     <!-- CARREGANDO -->
                     <div v-if="loading && !order" class="tracking-state">
                            <span class="material-symbols-rounded spin">
                                   progress_activity
                            </span>

                            <p>Carregando seu pedido...</p>
                     </div>

                     <!-- ERRO -->
                     <div v-else-if="error && !order" class="tracking-state">
                            <span class="material-symbols-rounded">
                                   cloud_off
                            </span>

                            <p>{{ error }}</p>

                            <button class="secondary-button" type="button" @click="start">
                                   Tentar novamente
                            </button>
                     </div>

                     <template v-else-if="order">

                            <!-- STATUS -->
                            <section class="tracking-hero">
                                   <div>
                                          <h1>{{ headline.title }}</h1>
                                          <p>{{ headline.text }}</p>
                                   </div>

                                   <div class="hero-art" :class="status">
                                          <span class="material-symbols-rounded filled">
                                                 {{ heroIcon }}
                                          </span>
                                   </div>
                            </section>

                            <!-- PREVISÃO E LINHA DO TEMPO -->
                            <section class="eta-card">
                                   <div class="eta-main">
                                          <small class="eta-title">
                                                 {{
                                                        isDelivered
                                                               ? 'Entregue às'
                                                               : isCanceled
                                                                      ? 'Situação do pedido'
                                                                      : 'Previsão de chegada'
                                                 }}
                                          </small>

                                          <div v-if="isDelivered" class="eta-number">
                                                 <strong>
                                                        {{ formatTime(order.timeline?.deliveredAt) }}
                                                 </strong>
                                          </div>

                                          <div v-else-if="isCanceled" class="eta-number">
                                                 <strong>Cancelado</strong>
                                          </div>

                                          <div v-else-if="status === 'ready'" class="eta-number">
                                                 <strong>Pronto!</strong>
                                          </div>

                                          <div v-else class="eta-number">
                                                 <strong>
                                                        {{ etaMinutes ?? '--' }}
                                                 </strong>

                                                 <span>min</span>
                                          </div>

                                          <small v-if="isActive && arrivalTime" class="eta-note">
                                                 Chega até {{ arrivalTime }}
                                          </small>
                                   </div>

                                   <ol class="eta-steps">
                                          <li v-for="step in steps" :key="step.key" :class="step.state">
                                                 <span class="step-dot">
                                                        <span v-if="step.state === 'done'"
                                                               class="material-symbols-rounded">
                                                               check
                                                        </span>

                                                        <span v-else-if="step.state === 'current'"
                                                               class="material-symbols-rounded filled">
                                                               {{ step.icon }}
                                                        </span>
                                                 </span>

                                                 <span class="step-label">
                                                        {{ step.label }}
                                                 </span>

                                                 <time>
                                                        {{ step.time }}
                                                 </time>
                                          </li>
                                   </ol>
                            </section>

                            <section v-if="pushSupported && order?.id !== 'demo'" class="push-notification-option">
                                   <div class="push-notification-information">
                                          <strong>Notificações do pedido</strong>

                                          <p>
                                                 Receba avisos quando o status do seu pedido mudar.
                                          </p>
                                   </div>

                                   <button v-if="!pushEnabled" type="button"
                                          :disabled="pushLoading || pushPermission === 'denied'" @click="enablePush">
                                          {{ pushLoading ? 'Ativando...' : 'Ativar notificações' }}
                                   </button>

                                   <button v-else type="button" :disabled="pushLoading" @click="disablePush">
                                          {{ pushLoading ? 'Desativando...' : 'Desativar notificações' }}
                                   </button>

                                   <p v-if="pushPermission === 'denied'" role="status">
                                          As notificações estão bloqueadas nas configurações do navegador.
                                   </p>

                                   <p v-if="pushError" role="alert">
                                          {{ pushError }}
                                   </p>
                            </section>

                            <!-- MAPA DE ENTREGA -->
                            <section v-if="showMap" class="tracking-map-wrap">
                                   <div ref="mapEl" class="tracking-map"></div>

                                   <button class="locate-button" type="button" @click="recenter"
                                          aria-label="Centralizar mapa">
                                          <span class="material-symbols-rounded">
                                                 my_location
                                          </span>
                                   </button>
                            </section>

                            <!-- AVISO QUANDO NÃO HÁ MAPA -->
                            <section v-else-if="mapUnavailableMessage" class="tracking-map-wrap map-unavailable">
                                   <span class="material-symbols-rounded filled">
                                          {{
                                                 isPickup
                                                        ? 'storefront'
                                                        : 'location_on'
                                          }}
                                   </span>

                                   <strong>
                                          {{
                                                 isPickup
                                                        ? 'Retirada na loja'
                                                        : 'Mapa indisponível'
                                          }}
                                   </strong>

                                   <p>{{ mapUnavailableMessage }}</p>
                            </section>

                            <!-- CONTATO E DETALHES -->
                            <section class="tracking-sheet">

                                   <!-- CONTATO COM A LOJA -->
                                   <div class="courier-card">
                                          <div class="courier-avatar">
                                                 <span class="material-symbols-rounded filled">
                                                        storefront
                                                 </span>
                                          </div>

                                          <div class="courier-info">
                                                 <strong>{{ storeName }}</strong>
                                                 <small>Atendimento da loja</small>
                                          </div>

                                          <a v-if="chatHref" class="contact-button" :href="chatHref" target="_blank"
                                                 rel="noopener noreferrer" aria-label="Conversar com a loja">
                                                 <span class="material-symbols-rounded filled">
                                                        chat
                                                 </span>
                                          </a>
                                   </div>

                                   <!-- DETALHES DO PEDIDO -->
                                   <div class="details-card" :class="{ open: detailsOpen }">
                                          <button class="details-toggle" type="button" :aria-expanded="detailsOpen"
                                                 @click="detailsOpen = !detailsOpen">
                                                 <span class="details-summary">
                                                        <strong>
                                                               Detalhes do pedido
                                                        </strong>

                                                        <small>
                                                               {{ itemsCount }}
                                                               {{
                                                                      itemsCount === 1
                                                                             ? 'item'
                                                                             : 'itens'
                                                               }}
                                                               · Subtotal
                                                               {{ formatPrice(order.subtotal) }}
                                                        </small>
                                                 </span>

                                                 <span class="material-symbols-rounded chevron">
                                                        expand_more
                                                 </span>
                                          </button>

                                          <div v-if="detailsOpen" class="details-body">
                                                 <!-- ENDEREÇO -->
                                                 <p v-if="order.destination?.address" class="details-address">
                                                        <span class="material-symbols-rounded filled">
                                                               location_on
                                                        </span>

                                                        {{ order.destination.address }}
                                                 </p>

                                                 <!-- ITENS -->
                                                 <div v-for="(item, index) in order.items" :key="item.id || index"
                                                        class="details-item">
                                                        <div>
                                                               <strong>
                                                                      {{ item.quantity }}x
                                                                      {{ item.name }}
                                                               </strong>

                                                               <small v-if="item.variantName">
                                                                      {{ item.variantName }}
                                                               </small>

                                                               <small v-for="(addon, i) in item.addons || []" :key="i">
                                                                      {{ addonText(addon) }}
                                                               </small>

                                                               <small v-if="item.notes">
                                                                      {{ item.notes }}
                                                               </small>
                                                        </div>

                                                        <span>
                                                               {{ formatPrice(item.total) }}
                                                        </span>
                                                 </div>

                                                 <!-- ENTREGA -->
                                                 <div class="details-total">
                                                        <span>Entrega</span>

                                                        <span>
                                                               {{
                                                                      Number(order.deliveryFee)
                                                                             ? formatPrice(order.deliveryFee)
                                                                             : 'Grátis'
                                                               }}
                                                        </span>
                                                 </div>

                                                 <!-- TOTAL -->
                                                 <div class="details-total strong">
                                                        <span>Total</span>

                                                        <span>
                                                               {{ formatPrice(order.total ?? order.subtotal) }}
                                                        </span>
                                                 </div>
                                          </div>
                                   </div>
                            </section>
                     </template>
              </div>
       </div>
</template>
