
self.addEventListener('push', event => {
       let data = {}

       try {
              data = event.data?.json() || {}
       } catch (error) {
              console.error(
                     '[PUSH] Erro ao interpretar notificação:',
                     error
              )
       }

       const title = data.title || 'Atualização do pedido'

       const options = {
              body: data.body || 'O status do seu pedido foi atualizado.',
              icon: '/icons/icon-192.png',
              badge: '/icons/icon-192.png',
              tag: data.tag || `order-${data.orderId || 'update'}`,
              renotify: true,
              data: {
                     orderId: data.orderId || null
              }
       }

       event.waitUntil(
              self.registration.showNotification(title, options)
       )
})

self.addEventListener('notificationclick', event => {
       event.notification.close()

       const orderId = event.notification.data?.orderId

       event.waitUntil(
              (async () => {
                     const url = new URL('/', self.location.origin)

                     if (orderId) {
                            url.searchParams.set('pushOrderId', orderId)
                     }

                     const clients = await self.clients.matchAll({
                            type: 'window',
                            includeUncontrolled: true
                     })

                     for (const client of clients) {
                            if (
                                   new URL(client.url).origin ===
                                   self.location.origin
                            ) {
                                   try {
                                          await client.navigate(url.toString())
                                          return await client.focus()
                                   } catch (error) {
                                          console.error(
                                                 '[PUSH] Erro ao navegar na janela:',
                                                 error
                                          )
                                   }
                            }
                     }

                     return self.clients.openWindow(url.toString())
              })()
       )
})
