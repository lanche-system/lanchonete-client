import { onBeforeUnmount, ref } from 'vue'
import api from '../services/api'

const POLL_INTERVAL = 8000
const FINAL_STATUS = ['delivered', 'canceled']

/*
 * Acompanha um pedido.
 *
 * Contrato esperado da API  ->  GET /orders/:id
 * {
 *   data: {
 *     id, code,
 *     status: 'confirmed' | 'preparing' | 'on_the_way' | 'delivered' | 'canceled',
 *     timeline: { confirmedAt, preparingAt, onTheWayAt, deliveredAt },   // ISO ou null
 *     estimatedArrival: '2026-12-08T13:05:00Z',
 *     store:       { name, lat, lng },
 *     destination: { address, lat, lng },
 *     courier:     { name, photo, rating, phone, lat, lng } | null,
 *     items:       [{ name, quantity, total, addons: [...], notes }],
 *     subtotal, deliveryFee, total
 *   }
 * }
 *
 * orderId === 'demo' liga uma simulação local, sem API, para testar a tela.
 */
export function useOrderTracking(orderId) {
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
                     const { data } = await api.get(`/orders/${orderId}`)

                     order.value = data.data
                     error.value = ''

                     if (FINAL_STATUS.includes(order.value?.status)) stop()
              } catch (err) {
                     console.error('Erro ao carregar pedido:', err)

                     if (!order.value) {
                            error.value = 'Não foi possível carregar o pedido. Tente novamente.'
                     }
              } finally {
                     loading.value = false
              }
       }

       function start() {
              stop()
              error.value = ''

              if (orderId === 'demo') {
                     loading.value = false
                     stopDemo = startDemo(order)

                     return
              }

              loading.value = true
              refresh()
              pollTimer = setInterval(refresh, POLL_INTERVAL)
       }

       onBeforeUnmount(stop)

       return { order, loading, error, start, stop, refresh }
}

/* Simulação: confirma -> prepara -> entregador anda até o destino -> entrega (~72 s) */
function startDemo(order) {
       const TOTAL = 72

       /* coordenadas de exemplo */
       const store = { name: 'LancheSystem', lat: -3.8905, lng: -38.459 }
       const destination = {
              address: 'Rua das Flores, 123 - Centro',
              lat: -3.8795,
              lng: -38.4405
       }

       const items = [
              { name: 'X-Burguer Artesanal', quantity: 1, total: 23.9, addons: ['1x Bacon extra'] },
              { name: 'Refrigerante 350 ml', quantity: 1, total: 6 }
       ]

       const startedAt = Date.now()
       const iso = seconds => new Date(startedAt + seconds * 1000).toISOString()

       function tick() {
              const t = (Date.now() - startedAt) / 1000

              const status =
                     t < 6 ? 'confirmed' : t < 14 ? 'preparing' : t < TOTAL ? 'on_the_way' : 'delivered'

              const progress = Math.min(1, Math.max(0, (t - 14) / (TOTAL - 14)))
              const remaining = status === 'delivered' ? 0 : Math.ceil(((TOTAL - t) / TOTAL) * 24)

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
                     estimatedArrival: new Date(Date.now() + remaining * 60000).toISOString(),
                     store,
                     destination,
                     courier:
                            t >= 14
                                   ? {
                                          name: 'Carlos Silva',
                                          photo: null,
                                          rating: 4.9,
                                          phone: '85988462790',
                                          lat: store.lat + (destination.lat - store.lat) * progress,
                                          lng: store.lng + (destination.lng - store.lng) * progress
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

              if (Date.now() - startedAt > TOTAL * 1000) clearInterval(timer)
       }, 1000)

       return () => clearInterval(timer)
}
