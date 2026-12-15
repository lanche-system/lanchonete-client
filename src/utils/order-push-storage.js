
const DB_NAME = 'lanchesystem-push'
const DB_VERSION = 1
const STORE_NAME = 'trackingTokens'

function openDatabase() {
       return new Promise((resolve, reject) => {
              const request = indexedDB.open(DB_NAME, DB_VERSION)

              request.onupgradeneeded = () => {
                     const database = request.result

                     if (!database.objectStoreNames.contains(STORE_NAME)) {
                            database.createObjectStore(STORE_NAME, {
                                   keyPath: 'orderId'
                            })
                     }
              }

              request.onsuccess = () => resolve(request.result)
              request.onerror = () => reject(request.error)
       })
}

export async function saveTrackingToken(orderId, token) {
       if (!orderId || !token) {
              throw new Error('ID do pedido ou token inválido.')
       }

       const database = await openDatabase()

       return new Promise((resolve, reject) => {
              const transaction = database.transaction(
                     STORE_NAME,
                     'readwrite'
              )

              transaction.objectStore(STORE_NAME).put({
                     orderId: String(orderId),
                     token
              })

              transaction.oncomplete = () => {
                     database.close()
                     resolve(true)
              }

              transaction.onerror = () => {
                     database.close()
                     reject(transaction.error)
              }

              transaction.onabort = () => {
                     database.close()
                     reject(transaction.error)
              }
       })
}

export async function getTrackingToken(orderId) {
       if (!orderId) return null

       const database = await openDatabase()

       return new Promise((resolve, reject) => {
              const transaction = database.transaction(
                     STORE_NAME,
                     'readonly'
              )

              const request = transaction
                     .objectStore(STORE_NAME)
                     .get(String(orderId))

              let token = null

              request.onsuccess = () => {
                     token = request.result?.token || null
              }

              transaction.oncomplete = () => {
                     database.close()
                     resolve(token)
              }

              transaction.onerror = () => {
                     database.close()
                     reject(transaction.error)
              }

              transaction.onabort = () => {
                     database.close()
                     reject(transaction.error)
              }
       })
}

export async function removeTrackingToken(orderId) {
       if (!orderId) return

       const database = await openDatabase()

       return new Promise((resolve, reject) => {
              const transaction = database.transaction(
                     STORE_NAME,
                     'readwrite'
              )

              transaction.objectStore(STORE_NAME).delete(String(orderId))

              transaction.oncomplete = () => {
                     database.close()
                     resolve(true)
              }

              transaction.onerror = () => {
                     database.close()
                     reject(transaction.error)
              }

              transaction.onabort = () => {
                     database.close()
                     reject(transaction.error)
              }
       })
}
