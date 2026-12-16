
import { onBeforeUnmount, ref, unref, watch } from 'vue'
import api from '../services/api'

const POLL_INTERVAL = 8000

const STORE_LOCATION = {
       name: 'LancheSystem',
       lat: -3.8546111,
       lng: -38.4575278
}

const FINAL_STATUS = ['delivered', 'canceled']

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

       const street = [address.street, address.number]
              .filter(Boolean)
              .join(', ')

       const neighborhood = address.neighborhood || ''
       const city = address.city || ''
       const state = address.state || ''

       const location = [neighborhood, city, state]
              .filter(Boolean)
              .join(' - ')

       return [street, address.complement, location]
              .filter(Boolean)
              .join(' · ')
}

function getCoordinates(address) {
       if (!address || typeof address !== 'object') {
              return null
       }

       const lat = Number(address.lat ?? address.latitude)
       const lng = Number(address.lng ?? address.longitude)

       if (
              !Number.isFinite(lat) ||
              !Number.isFinite(lng) ||
              lat < -90 ||
              lat > 90 ||
              lng < -180 ||
              lng > 180 ||
              (lat === 0 && lng === 0)
       ) {
              return null
       }

       return { lat, lng }
}

function transformOrder(data) {
       const history = data.history ?? []
       const address = data.deliveryAddress

       const destinationAddress = formatDestination(address)
       const coordinates = getCoordinates(address)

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

              store: STORE_LOCATION,

              destination: destinationAddress
                     ? {
                            address: destinationAddress,
                            lat: coordinates?.lat ?? null,
                            lng: coordinates?.lng ?? null
                     }
                     : null,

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

export function useOrderTracking(tokenSource) {
       const order = ref(null)
       const loading = ref(true)
       const error = ref('')

       let pollTimer = null
       let requestVersion = 0

       function getToken() {
              return unref(
                     typeof tokenSource === 'function'
                            ? tokenSource()
                            : tokenSource
              )
       }

       function stop() {
              clearInterval(pollTimer)
              pollTimer = null
              requestVersion++
       }

       async function refresh() {
              const token = getToken()

              if (!token) {
                     error.value = 'Token de acompanhamento não informado.'
                     loading.value = false
                     return
              }

              const currentRequest = ++requestVersion

              try {
                     const { data: response } = await api.get(
                            `/orders/track/${encodeURIComponent(token)}`
                     )

                     if (currentRequest !== requestVersion) return

                     const result = response?.data ?? response
                     const publicOrder = result?.order ?? result

                     order.value = transformOrder(publicOrder)
                     error.value = ''

                     if (FINAL_STATUS.includes(order.value.status)) {
                            clearInterval(pollTimer)
                            pollTimer = null
                     }
              } catch (err) {
                     if (currentRequest !== requestVersion) return

                     console.error('Erro ao carregar pedido:', err)

                     if (!order.value) {
                            error.value =
                                   err?.response?.status === 404
                                          ? 'Pedido não encontrado. Confira o link de acompanhamento.'
                                          : 'Não foi possível carregar o pedido. Tente novamente.'
                     }
              } finally {
                     if (currentRequest === requestVersion) {
                            loading.value = false
                     }
              }
       }

       function start() {
              stop()

              order.value = null
              error.value = ''
              loading.value = true

              const token = getToken()

              if (!token) {
                     error.value = 'Token de acompanhamento não informado.'
                     loading.value = false
                     return
              }

              if (token === 'demo') {
                     order.value = {
                            id: 'demo',
                            code: '#DEMO',
                            status: 'preparing',
                            fulfillment: 'DELIVERY',
                            store: STORE_LOCATION,
                            destination: null,
                            timeline: {},
                            items: [],
                            subtotal: 0,
                            deliveryFee: 0,
                            total: 0
                     }

                     loading.value = false
                     return
              }

              refresh()
              pollTimer = setInterval(refresh, POLL_INTERVAL)
       }

       watch(
              () => getToken(),
              () => start()
       )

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
