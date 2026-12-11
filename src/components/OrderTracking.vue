<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useOrderTracking } from '../composables/useOrderTracking'

const props = defineProps({
       orderId: { type: [String, Number], required: true },
       dark: Boolean,
       storeWhatsapp: { type: String, default: '' }
})

const emit = defineEmits(['close'])

const { order, loading, error, start } = useOrderTracking(props.orderId)

const detailsOpen = ref(false)
const mapEl = ref(null)

/* Relógio para a contagem regressiva */
const now = ref(Date.now())
let clock = null

/* ---------- Formatação ---------- */

function formatPrice(value) {
       return Number(value || 0).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
       })
}

function formatTime(value) {
       if (!value) return ''

       return new Date(value).toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit'
       })
}

function whatsappLink(phone, text = '') {
       let digits = String(phone || '').replace(/\D/g, '')

       if (!digits) return ''
       if (digits.length <= 11) digits = `55${digits}`

       return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

/* ---------- Estado do pedido ---------- */

const STEPS = [
       { key: 'confirmed', label: 'Pedido confirmado', at: 'confirmedAt', icon: 'receipt_long' },
       { key: 'preparing', label: 'Preparando seu pedido', at: 'preparingAt', icon: 'restaurant' },
       { key: 'on_the_way', label: 'A caminho', at: 'onTheWayAt', icon: 'two_wheeler' },
       { key: 'delivered', label: 'Entregue', at: 'deliveredAt', icon: 'home' }
]

const status = computed(() => order.value?.status)
const isActive = computed(() => !['delivered', 'canceled'].includes(status.value))
const statusIndex = computed(() => STEPS.findIndex(step => step.key === status.value))

const steps = computed(() =>
       STEPS.map((step, index) => {
              const state =
                     status.value === 'delivered' || index < statusIndex.value
                            ? 'done'
                            : index === statusIndex.value
                                   ? 'current'
                                   : 'pending'

              return { ...step, state, time: formatTime(order.value?.timeline?.[step.at]) }
       })
)

const headline = computed(() => {
       const courierName = order.value?.courier?.name?.split(' ')[0]

       switch (status.value) {
              case 'confirmed':
                     return { title: 'Pedido confirmado! ✅', text: 'A loja recebeu seu pedido e já vai começar a preparar.' }
              case 'preparing':
                     return { title: 'Preparando! 🍳', text: 'Seu pedido está sendo feito com todo o cuidado.' }
              case 'on_the_way':
                     return {
                            title: 'A caminho! 🚀',
                            text: courierName
                                   ? `${courierName} está a caminho com o seu pedido.`
                                   : 'Seu pedido saiu para entrega.'
                     }
              case 'delivered':
                     return { title: 'Entregue! 🎉', text: 'Bom apetite! Esperamos que você goste.' }
              case 'canceled':
                     return { title: 'Pedido cancelado', text: 'Se precisar, fale com a loja pelo botão Ajuda.' }
              default:
                     return { title: 'Carregando…', text: '' }
       }
})

const heroIcon = computed(
       () =>
              ({
                     confirmed: 'receipt_long',
                     preparing: 'restaurant',
                     on_the_way: 'two_wheeler',
                     delivered: 'celebration',
                     canceled: 'cancel'
              })[status.value] || 'receipt_long'
)

const etaMinutes = computed(() => {
       if (!order.value?.estimatedArrival) return null

       const diff = new Date(order.value.estimatedArrival).getTime() - now.value

       return Math.max(0, Math.ceil(diff / 60000))
})

const arrivalTime = computed(() => formatTime(order.value?.estimatedArrival))

/* ---------- Contato ---------- */

const courier = computed(() => order.value?.courier || null)

const person = computed(() =>
       courier.value
              ? { name: courier.value.name, role: 'Seu entregador' }
              : { name: order.value?.store?.name || 'Loja', role: 'Preparando seu pedido' }
)

const initials = computed(() =>
       (person.value.name || '?')
              .split(' ')
              .map(part => part[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()
)

const callHref = computed(() => {
       const phone = String(courier.value?.phone || '').replace(/\D/g, '')

       return phone ? `tel:+${phone.length <= 11 ? `55${phone}` : phone}` : ''
})

const chatHref = computed(() =>
       whatsappLink(
              courier.value?.phone || props.storeWhatsapp,
              `Olá! Sobre o pedido #${order.value?.code || order.value?.id}`
       )
)

function openHelp() {
       const link = whatsappLink(
              props.storeWhatsapp,
              `Olá! Preciso de ajuda com o pedido #${order.value?.code || props.orderId}`
       )

       if (link) window.open(link, '_blank', 'noopener')
}

/* ---------- Detalhes ---------- */

const itemsCount = computed(() =>
       (order.value?.items || []).reduce((total, item) => total + Number(item.quantity || 1), 0)
)

function addonText(addon) {
       return typeof addon === 'string' ? addon : `${addon.quantity || 1}x ${addon.name}`
}

/* ---------- Mapa (Leaflet + OpenStreetMap/CARTO) ---------- */

const TILES = {
       light: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
       dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
}

let map = null
let tiles = null
let storeMarker = null
let destMarker = null
let courierMarker = null
let doneLine = null
let restLine = null
let fitted = false

function pin(kind, icon) {
       return L.divIcon({
              className: '',
              html: `<div class="map-pin ${kind}"><span class="material-symbols-rounded filled">${icon}</span></div>`,
              iconSize: [42, 42],
              iconAnchor: [21, 21]
       })
}

function ensureMap() {
       if (map || !mapEl.value) return

       const { store, destination } = order.value || {}

       if (store?.lat == null || destination?.lat == null) return

       const accent =
              getComputedStyle(mapEl.value).getPropertyValue('--accent').trim() || '#D6175E'

       map = L.map(mapEl.value, { zoomControl: false }).setView([store.lat, store.lng], 14)

       map.attributionControl.setPrefix(false)

       tiles = L.tileLayer(props.dark ? TILES.dark : TILES.light, {
              maxZoom: 19,
              subdomains: 'abcd',
              attribution: '© OpenStreetMap · © CARTO'
       }).addTo(map)

       restLine = L.polyline([], { color: accent, weight: 4, dashArray: '2 9', lineCap: 'round' }).addTo(map)
       doneLine = L.polyline([], { color: accent, weight: 5, lineCap: 'round' }).addTo(map)

       storeMarker = L.marker([store.lat, store.lng], { icon: pin('store', 'storefront'), keyboard: false }).addTo(map)
       destMarker = L.marker([destination.lat, destination.lng], { icon: pin('dest', 'home'), keyboard: false }).addTo(map)

       setTimeout(() => map?.invalidateSize(), 150)
}

function recenter() {
       if (!map || !order.value) return

       const { store, destination } = order.value
       const points = [[store.lat, store.lng], [destination.lat, destination.lng]]

       if (courierMarker) points.push(courierMarker.getLatLng())

       map.fitBounds(L.latLngBounds(points), { padding: [60, 60], maxZoom: 16 })
}

function updateMap() {
       ensureMap()

       if (!map) return

       const { store, destination, courier: c, status: s } = order.value

       const from = [store.lat, store.lng]
       const to = [destination.lat, destination.lng]
       const courierPoint = s === 'on_the_way' && c?.lat != null ? [c.lat, c.lng] : null

       if (courierPoint) {
              if (courierMarker) {
                     courierMarker.setLatLng(courierPoint)
              } else {
                     courierMarker = L.marker(courierPoint, {
                            icon: pin('courier', 'two_wheeler'),
                            zIndexOffset: 500,
                            keyboard: false
                     }).addTo(map)
              }

              doneLine.setLatLngs([from, courierPoint])
              restLine.setLatLngs([courierPoint, to])
       } else {
              courierMarker?.remove()
              courierMarker = null

              doneLine.setLatLngs([])
              restLine.setLatLngs([from, to])
       }

       if (!fitted) {
              recenter()
              fitted = true
       }
}

watch(order, async () => {
       await nextTick()
       updateMap()
})

watch(
       () => props.dark,
       isDark => tiles?.setUrl(isDark ? TILES.dark : TILES.light)
)

onMounted(() => {
       start()
       clock = setInterval(() => (now.value = Date.now()), 1000)
})

onBeforeUnmount(() => {
       clearInterval(clock)
       map?.remove()
       map = null
})
</script>

<template>
       <div class="tracking" role="dialog" aria-label="Acompanhar pedido">
              <div class="tracking-inner">

                     <header class="tracking-header">
                            <button class="icon-button" @click="emit('close')" aria-label="Voltar">
                                   <span class="material-symbols-rounded">arrow_back</span>
                            </button>

                            <strong>Pedido #{{ order?.code || order?.id || orderId }}</strong>

                            <button class="help-button" @click="openHelp">Ajuda</button>
                     </header>

                     <div v-if="loading && !order" class="tracking-state">
                            <span class="material-symbols-rounded spin">progress_activity</span>
                            <p>Carregando seu pedido…</p>
                     </div>

                     <div v-else-if="error && !order" class="tracking-state">
                            <span class="material-symbols-rounded">cloud_off</span>
                            <p>{{ error }}</p>
                            <button class="secondary-button" @click="start">Tentar novamente</button>
                     </div>

                     <template v-else-if="order">

                            <!-- TÍTULO -->
                            <section class="tracking-hero">
                                   <div>
                                          <h1>{{ headline.title }}</h1>
                                          <p>{{ headline.text }}</p>
                                   </div>

                                   <div class="hero-art" :class="status">
                                          <span class="material-symbols-rounded filled">{{ heroIcon }}</span>
                                   </div>
                            </section>

                            <!-- PREVISÃO + LINHA DO TEMPO -->
                            <section class="eta-card">
                                   <div class="eta-main">
                                          <small class="eta-title">
                                                 {{ status === 'delivered' ? 'Entregue às' : 'Previsão de chegada' }}
                                          </small>

                                          <div v-if="status === 'delivered'" class="eta-number">
                                                 <strong>{{ formatTime(order.timeline?.deliveredAt) }}</strong>
                                          </div>

                                          <div v-else-if="status === 'canceled'" class="eta-number">
                                                 <strong>—</strong>
                                          </div>

                                          <div v-else class="eta-number">
                                                 <strong>{{ etaMinutes ?? '--' }}</strong>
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
                                                               class="material-symbols-rounded">check</span>
                                                        <span v-else-if="step.state === 'current'"
                                                               class="material-symbols-rounded filled">{{ step.icon
                                                               }}</span>
                                                 </span>

                                                 <span class="step-label">{{ step.label }}</span>
                                                 <time>{{ step.time }}</time>
                                          </li>
                                   </ol>
                            </section>

                            <!-- MAPA -->
                            <section class="tracking-map-wrap">
                                   <div ref="mapEl" class="tracking-map"></div>

                                   <button class="locate-button" @click="recenter" aria-label="Centralizar mapa">
                                          <span class="material-symbols-rounded">my_location</span>
                                   </button>
                            </section>

                            <!-- ENTREGADOR + DETALHES -->
                            <section class="tracking-sheet">
                                   <div class="courier-card">
                                          <div class="courier-avatar">
                                                 <img v-if="courier?.photo" :src="courier.photo" :alt="person.name" />
                                                 <span v-else>{{ initials }}</span>
                                          </div>

                                          <div class="courier-info">
                                                 <strong>{{ person.name }}</strong>

                                                 <span v-if="courier?.rating" class="courier-rating">
                                                        <span class="material-symbols-rounded filled">star</span>
                                                        {{ courier.rating }}
                                                 </span>

                                                 <small>{{ person.role }}</small>
                                          </div>

                                          <a v-if="callHref" class="contact-button" :href="callHref" aria-label="Ligar">
                                                 <span class="material-symbols-rounded filled">call</span>
                                          </a>

                                          <a v-if="chatHref" class="contact-button" :href="chatHref" target="_blank"
                                                 rel="noopener" aria-label="Conversar no WhatsApp">
                                                 <span class="material-symbols-rounded filled">chat</span>
                                          </a>
                                   </div>

                                   <div class="details-card" :class="{ open: detailsOpen }">
                                          <button class="details-toggle" :aria-expanded="detailsOpen"
                                                 @click="detailsOpen = !detailsOpen">
                                                 <span class="details-summary">
                                                        <strong>Detalhes do pedido</strong>
                                                        <small>
                                                               {{ itemsCount }} {{ itemsCount === 1 ? 'item' : 'itens'
                                                               }}
                                                               · Subtotal {{ formatPrice(order.subtotal) }}
                                                        </small>
                                                 </span>

                                                 <span class="material-symbols-rounded chevron">expand_more</span>
                                          </button>

                                          <div v-if="detailsOpen" class="details-body">
                                                 <p v-if="order.destination?.address" class="details-address">
                                                        <span class="material-symbols-rounded filled">location_on</span>
                                                        {{ order.destination.address }}
                                                 </p>

                                                 <div v-for="(item, index) in order.items" :key="index"
                                                        class="details-item">
                                                        <div>
                                                               <strong>{{ item.quantity }}x {{ item.name }}</strong>
                                                               <small v-for="(addon, i) in item.addons || []" :key="i">
                                                                      {{ addonText(addon) }}
                                                               </small>
                                                               <small v-if="item.notes">{{ item.notes }}</small>
                                                        </div>

                                                        <span>{{ formatPrice(item.total) }}</span>
                                                 </div>

                                                 <div class="details-total">
                                                        <span>Entrega</span>
                                                        <span>{{ Number(order.deliveryFee) ?
                                                               formatPrice(order.deliveryFee) : 'Grátis' }}</span>
                                                 </div>

                                                 <div class="details-total strong">
                                                        <span>Total</span>
                                                        <span>{{ formatPrice(order.total ?? order.subtotal) }}</span>
                                                 </div>
                                          </div>
                                   </div>
                            </section>
                     </template>
              </div>
       </div>
</template>
