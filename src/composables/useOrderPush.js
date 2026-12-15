
import { ref, unref, watch } from 'vue'
import api from '../services/api'

import {
       saveTrackingToken,
       getTrackingToken,
       removeTrackingToken
} from '../utils/order-push-storage'

function urlBase64ToUint8Array(base64String) {
       const padding = '='.repeat((4 - base64String.length % 4) % 4)

       const base64 = (base64String + padding)
              .replace(/-/g, '+')
              .replace(/_/g, '/')

       const rawData = window.atob(base64)

       return Uint8Array.from(
              [...rawData].map(char => char.charCodeAt(0))
       )
}

export function useOrderPush({ token, order }) {
       const supported = ref(false)
       const permission = ref('default')
       const enabled = ref(false)
       const loading = ref(false)
       const error = ref('')

       function getToken() {
              return unref(token)
       }

       function getOrderId() {
              return unref(order)?.id || null
       }

       async function getRegistration() {
              return navigator.serviceWorker.register('/sw.js', {
                     scope: '/'
              })
       }

       async function checkSupport() {
              supported.value = Boolean(
                     window.isSecureContext &&
                     'serviceWorker' in navigator &&
                     'PushManager' in window &&
                     'Notification' in window
              )

              enabled.value = false

              if (!supported.value) return

              permission.value = Notification.permission

              try {
                     const orderId = getOrderId()
                     const currentToken = getToken()

                     const registration = await getRegistration()

                     const subscription =
                            await registration.pushManager.getSubscription()

                     if (!subscription || !orderId || !currentToken) {
                            enabled.value = false
                            return
                     }

                     const savedToken = await getTrackingToken(orderId)

                     enabled.value = savedToken === currentToken
              } catch (err) {
                     console.error(
                            '[PUSH] Erro ao verificar inscrição:',
                            err
                     )

                     enabled.value = false
              }
       }

       async function enable() {
              if (loading.value) return

              const currentToken = getToken()
              const orderId = getOrderId()

              if (!currentToken || !orderId || String(orderId) === 'demo') {
                     error.value = 'Não foi possível identificar o pedido.'
                     return
              }

              if (!supported.value) {
                     error.value =
                            'Este navegador não oferece suporte às notificações push.'
                     return
              }

              loading.value = true
              error.value = ''

              try {
                     const result = await Notification.requestPermission()

                     permission.value = result

                     if (result !== 'granted') {
                            throw new Error(
                                   'Permissão para notificações não concedida.'
                            )
                     }

                     const { data: keyResponse } = await api.get(
                            '/orders/push/public-key'
                     )

                     const publicKey = keyResponse?.data?.publicKey

                     if (!publicKey) {
                            throw new Error(
                                   'Não foi possível obter a chave pública VAPID.'
                            )
                     }

                     const registration = await getRegistration()

                     let subscription =
                            await registration.pushManager.getSubscription()

                     if (!subscription) {
                            subscription =
                                   await registration.pushManager.subscribe({
                                          userVisibleOnly: true,
                                          applicationServerKey:
                                                 urlBase64ToUint8Array(publicKey)
                                   })
                     }

                     await api.post(
                            `/orders/track/${encodeURIComponent(currentToken)}/push-subscription`,
                            {
                                   subscription: subscription.toJSON()
                            }
                     )

                     await saveTrackingToken(orderId, currentToken)

                     enabled.value = true
              } catch (err) {
                     console.error(
                            '[PUSH] Erro ao ativar notificações:',
                            err
                     )

                     error.value =
                            err?.response?.data?.message ||
                            err.message ||
                            'Não foi possível ativar as notificações.'

                     enabled.value = false
              } finally {
                     loading.value = false
              }
       }

       async function disable() {
              if (loading.value) return

              const currentToken = getToken()
              const orderId = getOrderId()

              if (!currentToken || !orderId) return

              loading.value = true
              error.value = ''

              try {
                     const registration = await getRegistration()

                     const subscription =
                            await registration.pushManager.getSubscription()

                     if (subscription) {
                            await api.delete(
                                   `/orders/track/${encodeURIComponent(currentToken)}/push-subscription`,
                                   {
                                          data: {
                                                 endpoint: subscription.endpoint
                                          }
                                   }
                            )
                     }

                     await removeTrackingToken(orderId)

                     enabled.value = false
              } catch (err) {
                     console.error(
                            '[PUSH] Erro ao desativar notificações:',
                            err
                     )

                     error.value =
                            err?.response?.data?.message ||
                            'Não foi possível desativar as notificações.'
              } finally {
                     loading.value = false
              }
       }

       // Reavalia quando o pedido ou o token mudar.
       watch(
              () => [
                     getToken(),
                     getOrderId()
              ],
              () => {
                     checkSupport()
              },
              { immediate: true }
       )

       return {
              supported,
              permission,
              enabled,
              loading,
              error,
              enable,
              disable
       }
}
