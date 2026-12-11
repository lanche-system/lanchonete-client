import { onBeforeUnmount, ref } from 'vue'
import api from '../services/api'

const POLL_INTERVAL = 8000

const FINAL_STATUS = [
       'delivered',
       'canceled'
]

const STATUS_MAP = {
       PENDING: 'pending',
       CONFIRMED: 'confirmed',
       PREPARING: 'preparing',
       READY: 'ready',
       OUT_FOR_DELIVERY: 'on_the_way',
       COMPLETED: 'delivered',
       CANCELLED: 'canceled'
}

function getHistoryDate(history, status) {
       return history.find(item => item.newStatus === status)?.createdAt ?? null
}

function formatDestination(address) {
       if (!address || typeof address !== 'object') return null

       const street = [
              address.street,
              address.number
       ].filter(Boolean).join(', ')

       const location = [
              address.neighborhood,
              address.city
       ].filter(Boolean).join(' - ')

       return [street, location].filter(Boolean).join(' · ')
}

function transformOrder(data) {
       const history = data.history ?? []

       const destination = formatDestination(data.deliveryAddress)

       return {
              id: data.id,

              code: `#${data.orderNumber}`,

              status: STATUS_MAP[data.status] ?? 'pending',

              fulfillment: data.fulfillment,

              timeline: {
                     confirmedAt:
                            getHistoryDate(history, 'CONFIRMED') ??
                            data.acceptedAt ??
                            null,

                     preparingAt: getHistoryDate(history, 'PREPARING'),

                     readyAt: getHistoryDate(history, 'READY'),

                     onTheWayAt: getHistoryDate(history, 'OUT_FOR_DELIVERY'),

                     deliveredAt:
                            getHistoryDate(history, 'COMPLETED') ??
                            data.completedAt ??
                            null
              },

              estimatedArrival: null,

              store: {
                     name: 'LancheSystem',
                     lat: null,
                     lng: null
              },

              destination: destination
                     ? {
                            address: destination,
                            lat: null,
                            lng: null
                     }
                     : null,

              courier: null,

              items: (data.items ?? []).map(item => ({
                     id: item.id,
                     name: item.name,
                     variantName: item.variantName,
                     quantity: item.quantity,
                     unitPrice: Number(item.unitPrice),
                     total: Number(item.total),

                     notes: item.observations,

                     addons: (item.addons ?? []).map(addon =>
                            `${addon.quantity}x ${addon.name}`
                     )
              })),

              subtotal: Number(data.subtotal ?? 0),
              deliveryFee: Number(data.deliveryFee ?? 0),
              total: Number(data.total ?? 0),

              deliveryStatus: data.delivery?.status ?? null,

              createdAt: data.createdAt,
              canceledAt: data.cancelledAt ?? null
       }
}

/*
 * Acompanha pedido público por token.
 *
 * Endpoint:
 * GET /orders/track/:token
 *
 * O token é uma credencial privada de acesso ao acompanhamento.
 * Não utilize orderNumber ou UUID como substituto.
 *
 * orderId === 'demo' liga uma simulação local.
 */

export function useOrderTracking(token) {
       const order = ref(null)
       const loading = ref(true)
       const error = ref('')

       let pollTimer = null
       let stopDemo = null

       function stop() {
              clearInterval(pollTimer)
              pollTimer = null

              stopDemo?.()
              stopDemo = null
       }

       async function refresh() {
              try {
                     const { data } = await api.get(
                            `/orders/track/${encodeURIComponent(token)}`
                     )

                     order.value = transformOrder(data.data)
                     error.value = ''

                     if (FINAL_STATUS.includes(order.value.status)) {
                            stop()
                     }
              } catch (err) {
                     console.error('Erro ao carregar pedido:', err)

                     if (!order.value) {
                            error.value =
                                   err?.response?.status === 404
                                          ? 'Pedido não encontrado. Confira o link de acompanhamento.'
                                          : 'Não foi possível carregar o pedido. Tente novamente.'
                     }
              } finally {
                     loading.value = false
              }
       }

       function start() {
              stop()
              error.value = ''

              if (token === 'demo') {
                     loading.value = false
                     stopDemo = startDemo(order)
                     return
              }

              if (!token) {
                     loading.value = false
                     error.value = 'Token de acompanhamento não informado.'
                     return
              }

              loading.value = true

              refresh()

              pollTimer = setInterval(refresh, POLL_INTERVAL)
       }

       onBeforeUnmount(stop)

       return {
              order,
              loading,
              error,
              start,
              stop,
              refresh
       }
}

/* ==========================================
   SIMULAÇÃO LOCAL
========================================== */

function startDemo(order) {
       const TOTAL = 72

       const store = {
              name: 'LancheSystem',
              lat: -3.8905,
              lng: -38.459
       }

       const destination = {
              address: 'Rua das Flores, 123 - Centro',
              lat: -3.8795,
              lng: -38.4405
       }

       const items = [
              {
                     name: 'X-Burguer Artesanal',
                     quantity: 1,
                     total: 23.9,
                     addons: ['1x Bacon extra']
              },
              {
                     name: 'Refrigerante 350 ml',
                     quantity: 1,
                     total: 6,
                     addons: []
              }
       ]

       const startedAt = Date.now()

       const iso = seconds =>
              new Date(startedAt + seconds * 1000).toISOString()

       function tick() {
              const t = (Date.now() - startedAt) / 1000

              const status =
                     t < 6
                            ? 'confirmed'
                            : t < 14
                                   ? 'preparing'
                                   : t < TOTAL
                                          ? 'on_the_way'
                                          : 'delivered'

              const progress = Math.min(
                     1,
                     Math.max(0, (t - 14) / (TOTAL - 14))
              )

              const remaining = status === 'delivered'
                     ? 0
                     : Math.ceil(((TOTAL - t) / TOTAL) * 24)

              order.value = {
                     id: 'demo',
                     code: 'LS2456783',
                     status,

                     timeline: {
                            confirmedAt: iso(0),
                            preparingAt: t >= 6 ? iso(6) : null,
                            onTheWayAt: t >= 14 ? iso(14) : null,
                            deliveredAt: t >= TOTAL ? iso(TOTAL) : null
                     },

                     estimatedArrival: new Date(
                            Date.now() + remaining * 60000
                     ).toISOString(),

                     store,

                     destination,

                     courier:
                            t >= 14
                                   ? {
                                          name: 'Carlos Silva',
                                          photo: null,
                                          rating: 4.9,
                                          phone: '85988462790',

                                          lat:
                                                 store.lat +
                                                 (destination.lat - store.lat) * progress,

                                          lng:
                                                 store.lng +
                                                 (destination.lng - store.lng) * progress
                                   }
                                   : null,

                     items,

                     subtotal: 29.9,
                     deliveryFee: 0,
                     total: 29.9
              }
       }

       tick()

       const timer = setInterval(() => {
              tick()

              if (Date.now() - startedAt > TOTAL * 1000) {
                     clearInterval(timer)
              }
       }, 1000)

       return () => clearInterval(timer)
}