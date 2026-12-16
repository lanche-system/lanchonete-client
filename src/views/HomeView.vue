
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import '@google/model-viewer'

import CheckoutSheet from '../components/CheckoutSheet.vue'
import OrderTracking from '../components/OrderTracking.vue'
import api from '../services/api'
import { getTrackingToken } from '../utils/order-push-storage'

/* ==========================================
   DADOS DA LOJA
========================================== */

const store = {
       name: 'Sou Um Milagre',
       tags: 'Lanches, Hambúrgueres, Porções',
       whatsapp: '5585988462790'
}

/* ==========================================
   PRODUTOS E CATEGORIAS
========================================== */

const products = ref([])
const categories = ref([])

const selectedCategory = ref('all')
const selectedProduct = ref(null)

const search = ref('')
const loading = ref(true)
const errorMessage = ref('')

/* ==========================================
   CARRINHO
========================================== */

const cart = ref([])
const showCart = ref(false)
const checkoutOpen = ref(false)

const productVariants = ref([])
const productAddons = ref([])

const selectedVariant = ref(null)
const selectedAddons = ref([])

const productQuantity = ref(1)
const productNotes = ref('')

/* ==========================================
   FAVORITOS E COMPARTILHAMENTO
========================================== */

const storeFavorite = ref(
       localStorage.getItem('lanchesystem-store-favorite') === '1'
)

function toggleStoreFavorite() {
       storeFavorite.value = !storeFavorite.value

       localStorage.setItem(
              'lanchesystem-store-favorite',
              storeFavorite.value ? '1' : '0'
       )
}

async function shareStore() {
       const data = {
              title: store.name,
              url: window.location.href
       }

       if (navigator.share) {
              try {
                     await navigator.share(data)
              } catch {
                     // Compartilhamento cancelado.
              }

              return
       }

       try {
              await navigator.clipboard.writeText(data.url)
              showToast('Link da loja copiado!')
       } catch {
              showToast('Não foi possível copiar o link.')
       }
}

/* ==========================================
   NOTIFICAÇÕES
========================================== */

const toast = ref('')
let toastTimer = null

function showToast(message) {
       toast.value = message

       clearTimeout(toastTimer)

       toastTimer = setTimeout(() => {
              toast.value = ''
       }, 3500)
}

/* ==========================================
   ACOMPANHAMENTO DE PEDIDOS
========================================== */

const trackingOrderId = ref(null)

const trackingToken = ref(
       localStorage.getItem('lanchesystem-active-order-token') || ''
)

const activeOrderId = ref(
       localStorage.getItem('lanchesystem-active-order') || ''
)

function updateTrackingUrl(token = null) {
       const url = new URL(window.location.href)

       url.searchParams.delete('pushOrderId')
       url.searchParams.delete('openTracking')

       if (token) {
              url.searchParams.set('tracking', token)
       } else {
              url.searchParams.delete('tracking')
       }

       window.history.replaceState({}, '', url.toString())
}

function openTracking(orderId, token = trackingToken.value) {
       if (orderId === 'demo') {
              trackingOrderId.value = 'demo'
              return
       }

       if (!token) {
              showToast(
                     'Não foi possível localizar o link de acompanhamento.'
              )
              return
       }

       trackingOrderId.value = String(orderId || 'public')
       trackingToken.value = token

       activeOrderId.value = String(orderId || 'public')

       localStorage.setItem(
              'lanchesystem-active-order',
              activeOrderId.value
       )

       localStorage.setItem(
              'lanchesystem-active-order-token',
              token
       )

       updateTrackingUrl(token)
}

function closeTracking() {
       trackingOrderId.value = null

       updateTrackingUrl()
}

async function restoreTracking() {
       const params = new URLSearchParams(window.location.search)

       const publicToken = params.get('tracking')
       const pushOrderId = params.get('pushOrderId')

       // 1. Notificação push: recupera o token pelo ID.
       if (pushOrderId) {
              try {
                     const savedToken = await getTrackingToken(pushOrderId)

                     if (!savedToken) {
                            showToast(
                                   'Não foi possível recuperar o acompanhamento deste pedido neste dispositivo.'
                            )
                            return
                     }

                     openTracking(pushOrderId, savedToken)
                     return
              } catch (error) {
                     console.error(
                            '[PUSH] Erro ao recuperar token:',
                            error
                     )

                     showToast(
                            'Não foi possível abrir o pedido pela notificação.'
                     )
                     return
              } finally {
                     const url = new URL(window.location.href)

                     url.searchParams.delete('pushOrderId')

                     window.history.replaceState(
                            {},
                            '',
                            url.toString()
                     )
              }
       }

       // 2. Link público de acompanhamento.
       if (publicToken) {
              openTracking('public', publicToken)
              return
       }

       // 3. Recupera os dados do último pedido.
       trackingToken.value =
              localStorage.getItem('lanchesystem-active-order-token') || ''

       activeOrderId.value =
              localStorage.getItem('lanchesystem-active-order') || ''
}

/* ==========================================
   MENU LATERAL
========================================== */

const menuOpen = ref(false)

const menuItems = [
       { id: 'orders', label: 'Meus pedidos', icon: 'receipt_long' },
       { id: 'about', label: 'Sobre a loja', icon: 'storefront' },
       { id: 'whatsapp', label: 'Falar com a loja', icon: 'chat' }
]

function openWhatsapp() {
       const text = encodeURIComponent(
              `Olá, ${store.name}! Gostaria de fazer uma pergunta.`
       )

       window.open(
              `https://wa.me/${store.whatsapp}?text=${text}`,
              '_blank',
              'noopener'
       )
}

function menuAction(item) {
       menuOpen.value = false

       if (item.id === 'whatsapp') {
              openWhatsapp()
              return
       }

       if (item.id === 'about') {
              showToast(
                     'Em breve: horário, endereço e formas de pagamento.'
              )
              return
       }

       if (item.id === 'orders') {
              if (activeOrderId.value && trackingToken.value) {
                     openTracking(
                            activeOrderId.value,
                            trackingToken.value
                     )
                     return
              }

              showToast('Você ainda não possui pedidos para acompanhar.')
       }
}

/* ==========================================
   TECLADO
========================================== */

function onKeydown(event) {
       if (event.key !== 'Escape') return

       menuOpen.value = false

       if (trackingOrderId.value) {
              closeTracking()
              return
       }

       if (checkoutOpen.value) {
              checkoutOpen.value = false
              return
       }

       if (selectedProduct.value) {
              closeProduct()
              return
       }

       if (showCart.value) {
              showCart.value = false
       }
}

/* ==========================================
   NAVEGAÇÃO INFERIOR
========================================== */

const activeTab = ref('home')
const searchInput = ref(null)

const navItems = [
       { id: 'home', label: 'Início', icon: 'home' },
       { id: 'search', label: 'Buscar', icon: 'search' },
       { id: 'orders', label: 'Pedidos', icon: 'receipt_long' }
]

function goToTab(item) {
       activeTab.value = item.id

       if (item.id === 'home') {
              window.scrollTo({
                     top: 0,
                     behavior: 'smooth'
              })

              return
       }

       if (item.id === 'search') {
              searchInput.value?.scrollIntoView({
                     behavior: 'smooth',
                     block: 'center'
              })

              searchInput.value?.focus({
                     preventScroll: true
              })

              return
       }

       menuAction(item)
}

/* ==========================================
   TEMA
========================================== */

const theme = ref(
       localStorage.getItem('lanchesystem-theme') || 'light'
)

const isDark = computed(
       () => theme.value === 'dark'
)

function toggleTheme() {
       theme.value = isDark.value ? 'light' : 'dark'

       localStorage.setItem(
              'lanchesystem-theme',
              theme.value
       )
}

/* ==========================================
   FORMATAÇÃO
========================================== */

function formatPrice(value) {
       return Number(value || 0).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
       })
}

/* ==========================================
   FILTROS E PRODUTOS
========================================== */

const featuredProducts = computed(() =>
       products.value.filter(product => product.isFeatured)
)

const tabs = computed(() => {
       const list = []

       if (featuredProducts.value.length) {
              list.push({
                     id: 'featured',
                     name: 'Recomendados'
              })
       }

       list.push({
              id: 'all',
              name: 'Todos'
       })

       categories.value.forEach(category => {
              list.push({
                     id: category.id,
                     name: category.name
              })
       })

       return list
})

const filteredProducts = computed(() => {
       let result = products.value

       if (selectedCategory.value === 'featured') {
              result = result.filter(
                     product => product.isFeatured
              )
       } else if (selectedCategory.value !== 'all') {
              result = result.filter(
                     product => product.categoryId === selectedCategory.value
              )
       }

       if (search.value.trim()) {
              const term = search.value.toLowerCase().trim()

              result = result.filter(product =>
                     `${product.name} ${product.description || ''}`
                            .toLowerCase()
                            .includes(term)
              )
       }

       return result
})

const sectionTitle = computed(() => {
       if (search.value) {
              return 'Resultados da pesquisa'
       }

       if (selectedCategory.value === 'featured') {
              return 'Recomendados para você'
       }

       if (selectedCategory.value === 'all') {
              return 'Cardápio completo'
       }

       return categories.value.find(
              category => category.id === selectedCategory.value
       )?.name
})

/* ==========================================
   CARRINHO - VALORES
========================================== */

const cartQuantity = computed(() =>
       cart.value.reduce(
              (total, item) => total + item.quantity,
              0
       )
)

const cartTotal = computed(() =>
       cart.value.reduce(
              (total, item) => total + item.total,
              0
       )
)

/* ==========================================
   CARREGAMENTO DO CARDÁPIO
========================================== */

async function loadProducts() {
       loading.value = true
       errorMessage.value = ''

       try {
              const { data } = await api.get('/products')

              products.value = data.data || []

              const categoryMap = new Map()

              products.value.forEach(product => {
                     if (product.category) {
                            categoryMap.set(
                                   product.category.id,
                                   product.category
                            )
                     }
              })

              categories.value = [
                     ...categoryMap.values()
              ]

              if (featuredProducts.value.length) {
                     selectedCategory.value = 'featured'
              } else {
                     selectedCategory.value = 'all'
              }
       } catch (error) {
              console.error(
                     'Erro ao carregar produtos:',
                     error
              )

              errorMessage.value =
                     'Não foi possível carregar o cardápio. Tente novamente.'
       } finally {
              loading.value = false
       }
}

/* ==========================================
   DETALHES DO PRODUTO
========================================== */

async function openProduct(product) {
       selectedProduct.value = product

       productVariants.value = []
       productAddons.value = []

       selectedVariant.value = null
       selectedAddons.value = []

       productQuantity.value = 1
       productNotes.value = ''

       try {
              const requests = []

              if (product.hasVariants) {
                     requests.push(
                            api.get(`/products/${product.id}/variants`)
                     )
              } else {
                     requests.push(
                            Promise.resolve({
                                   data: {
                                          data: []
                                   }
                            })
                     )
              }

              requests.push(
                     api.get(`/products/${product.id}/addons`)
              )

              const [
                     variantsResponse,
                     addonsResponse
              ] = await Promise.all(requests)

              productVariants.value =
                     variantsResponse.data.data || []

              productAddons.value =
                     addonsResponse.data.data || []

              if (productVariants.value.length) {
                     selectedVariant.value =
                            productVariants.value[0]
              }
       } catch (error) {
              console.error(
                     'Erro ao carregar detalhes:',
                     error
              )

              showToast(
                     'Não foi possível carregar todas as opções do produto.'
              )
       }
}

function closeProduct() {
       selectedProduct.value = null
}

function addonQuantity(addonId) {
       return selectedAddons.value.find(
              item => item.addonId === addonId
       )?.quantity || 0
}

function updateAddon(addon, amount) {
       const current = addonQuantity(addon.addonId)

       const min = addon.minQuantity || 0
       const max = addon.maxQuantity || 99

       const next = Math.max(
              min,
              Math.min(max, current + amount)
       )

       selectedAddons.value = selectedAddons.value.filter(
              item => item.addonId !== addon.addonId
       )

       if (next > 0) {
              selectedAddons.value.push({
                     addonId: addon.addonId,
                     quantity: next
              })
       }
}

/* ==========================================
   PREÇO DO PRODUTO SELECIONADO
========================================== */

const selectedProductPrice = computed(() => {
       if (!selectedProduct.value) return 0

       const basePrice = selectedVariant.value
              ? Number(selectedVariant.value.price)
              : Number(selectedProduct.value.price)

       const addonsPrice = selectedAddons.value.reduce(
              (total, selected) => {
                     const addon = productAddons.value.find(
                            item => item.addonId === selected.addonId
                     )

                     if (!addon || addon.isIncluded) {
                            return total
                     }

                     return total + (
                            Number(addon.price || 0) *
                            selected.quantity
                     )
              },
              0
       )

       return basePrice + addonsPrice
})

/* ==========================================
   ADICIONAR AO CARRINHO
========================================== */

function addToCart() {
       if (!selectedProduct.value) return

       const product = selectedProduct.value

       const addons = selectedAddons.value.map(selected => {
              const addon = productAddons.value.find(
                     item => item.addonId === selected.addonId
              )

              return {
                     addonId: selected.addonId,
                     name: addon?.addon?.name || 'Adicional',
                     quantity: selected.quantity,
                     price: addon?.isIncluded
                            ? 0
                            : Number(addon?.price || 0)
              }
       })

       const unitPrice = selectedProductPrice.value

       cart.value.push({
              id: crypto.randomUUID(),
              productId: product.id,
              name: product.name,
              image: product.image,
              variantId: selectedVariant.value?.id || null,
              variantName: selectedVariant.value?.name || null,
              addons,
              notes: productNotes.value,
              quantity: productQuantity.value,
              unitPrice,
              total: unitPrice * productQuantity.value
       })

       closeProduct()

       showToast('Produto adicionado ao carrinho!')
}

function removeCartItem(id) {
       cart.value = cart.value.filter(
              item => item.id !== id
       )
}

function changeCartQuantity(id, amount) {
       const item = cart.value.find(
              item => item.id === id
       )

       if (!item) return

       item.quantity = Math.max(
              1,
              item.quantity + amount
       )

       item.total = item.unitPrice * item.quantity
}

function selectTab(id) {
       selectedCategory.value = id
       search.value = ''
}

/* ==========================================
   CHECKOUT
========================================== */

function checkout() {
       if (!cart.value.length) return

       showCart.value = false
       checkoutOpen.value = true
}

function onOrderPlaced(payload) {
       checkoutOpen.value = false

       cart.value = []

       const result = payload?.data || payload || {}

       const order = result.order || result

       const token =
              result.trackingToken ||
              order.trackingToken

       if (!order.id || !token) {
              console.error(
                     'Retorno do pedido sem dados de acompanhamento:',
                     payload
              )

              showToast(
                     'Pedido realizado, mas não foi possível abrir o acompanhamento.'
              )

              return
       }

       openTracking(
              order.id,
              token
       )
}

/* ==========================================
   CICLO DE VIDA
========================================== */

onMounted(() => {
       loadProducts()

       restoreTracking()

       if (
              new URLSearchParams(window.location.search).get('demo') ===
              'tracking'
       ) {
              openTracking('demo')
       }

       window.addEventListener(
              'keydown',
              onKeydown
       )
})

onBeforeUnmount(() => {
       window.removeEventListener(
              'keydown',
              onKeydown
       )

       clearTimeout(toastTimer)
})
</script>

<template>
       <main class="client-app" :class="`theme-${theme}`">

              <!-- CAPA DA LOJA -->
              <header class="store-cover">
                     <div class="cover-actions">
                            <button
                                   class="round-button"
                                   aria-label="Abrir menu"
                                   @click="menuOpen = true"
                            >
                                   <span class="material-symbols-rounded">menu</span>
                            </button>

                            <div class="cover-actions-right">
                                   <button
                                          class="round-button"
                                          @click="shareStore"
                                          aria-label="Compartilhar"
                                   >
                                          <span class="material-symbols-rounded">ios_share</span>
                                   </button>

                                   <button
                                          class="round-button favorite"
                                          :class="{ active: storeFavorite }"
                                          @click="toggleStoreFavorite"
                                          :aria-label="storeFavorite ? 'Remover dos favoritos' : 'Favoritar loja'"
                                   >
                                          <span
                                                 class="material-symbols-rounded"
                                                 :class="{ filled: storeFavorite }"
                                          >
                                                 favorite
                                          </span>
                                   </button>
                            </div>
                     </div>
              </header>

              <!-- INFORMAÇÕES DA LOJA -->
              <section class="store-info">
                     <div class="store-logo">
                            <span class="material-symbols-rounded filled">restaurant</span>
                     </div>

                     <h1 class="store-name">
                            {{ store.name }}
                            <span class="material-symbols-rounded filled verified">verified</span>
                     </h1>

                     <p class="store-tags">
                            {{ store.tags }}
                     </p>

                     <!-- PESQUISA -->
                     <div class="search-box">
                            <span class="material-symbols-rounded">search</span>

                            <input
                                   ref="searchInput"
                                   v-model="search"
                                   type="search"
                                   placeholder="Busque por pratos ou lanches"
                            />
                     </div>
              </section>

              <!-- ABAS DE CATEGORIAS -->
              <nav class="menu-tabs" aria-label="Categorias do cardápio">
                     <div class="menu-tabs-inner">
                            <button
                                   v-for="tab in tabs"
                                   :key="tab.id"
                                   :class="{ active: selectedCategory === tab.id }"
                                   @click="selectTab(tab.id)"
                            >
                                   {{ tab.name }}
                            </button>
                     </div>
              </nav>

              <!-- PRODUTOS -->
              <section class="products-section">
                     <h2 class="section-title">{{ sectionTitle }}</h2>

                     <div v-if="loading" class="loading-list">
                            <div
                                   v-for="n in 4"
                                   :key="n"
                                   class="skeleton-card"
                            ></div>
                     </div>

                     <div v-else-if="errorMessage" class="empty-state">
                            <span class="material-symbols-rounded">cloud_off</span>
                            <p>{{ errorMessage }}</p>
                            <button @click="loadProducts">Tentar novamente</button>
                     </div>

                     <div v-else-if="!filteredProducts.length" class="empty-state">
                            <span class="material-symbols-rounded">search_off</span>
                            <p>Nenhum produto encontrado.</p>
                     </div>

                     <div v-else class="product-list">
                            <article
                                   v-for="product in filteredProducts"
                                   :key="product.id"
                                   class="product-card"
                                   role="button"
                                   tabindex="0"
                                   @click="openProduct(product)"
                                   @keydown.enter="openProduct(product)"
                            >
                                   <div class="product-image">
                                          <img
                                                 v-if="product.image"
                                                 :src="product.image"
                                                 :alt="product.name"
                                                 loading="lazy"
                                          />
                                          <span v-else>🍔</span>
                                   </div>

                                   <div class="product-info">
                                          <strong>{{ product.name }}</strong>
                                          <p>{{ product.description }}</p>
                                          <span class="product-price">
                                                 {{ formatPrice(product.price) }}
                                          </span>
                                   </div>

                                   <button
                                          class="add-product"
                                          :aria-label="`Adicionar ${product.name}`"
                                          @click.stop="openProduct(product)"
                                   >
                                          <span class="material-symbols-rounded">add</span>
                                   </button>
                            </article>
                     </div>
              </section>

              <!-- BARRA DO CARRINHO -->
              <button
                     v-if="cartQuantity"
                     class="floating-cart"
                     @click="showCart = true"
              >
                     <span class="cart-icon">
                            <span class="material-symbols-rounded filled">shopping_bag</span>
                            <i class="cart-badge">{{ cartQuantity }}</i>
                     </span>

                     <span class="cart-summary">
                            <strong>
                                   {{ cartQuantity }}
                                   {{ cartQuantity === 1 ? 'item' : 'itens' }}
                            </strong>
                            <small>{{ formatPrice(cartTotal) }}</small>
                     </span>

                     <strong class="cart-label">Ver carrinho</strong>
                     <span class="material-symbols-rounded">chevron_right</span>
              </button>

              <!-- NAVEGAÇÃO INFERIOR -->
              <nav class="glass-nav" aria-label="Navegação principal">
                     <button
                            v-for="item in navItems"
                            :key="item.id"
                            :class="{ active: activeTab === item.id }"
                            :aria-current="activeTab === item.id ? 'page' : undefined"
                            @click="goToTab(item)"
                     >
                            <span
                                   class="material-symbols-rounded"
                                   :class="{ filled: activeTab === item.id }"
                            >
                                   {{ item.icon }}
                            </span>
                            <small>{{ item.label }}</small>
                     </button>
              </nav>

              <!-- DETALHES DO PRODUTO -->
              <div
                     v-if="selectedProduct"
                     class="modal-overlay product-detail-overlay"
                     @click.self="closeProduct"
              >
                     <section
                            class="product-modal product-detail-modal"
                            role="dialog"
                            aria-modal="true"
                            :aria-label="`Detalhes de ${selectedProduct.name}`"
                     >

                            <!-- IMAGEM / MODELO 3D -->
                            <div
                                   class="product-detail-hero"
                                   :class="{ 'has-3d-model': selectedProduct.modelUrl }"
                            >
                                   <component
                                          v-if="selectedProduct.modelUrl"
                                          :is="'model-viewer'"
                                          :src="selectedProduct.modelUrl"
                                          :alt="`Modelo 3D de ${selectedProduct.name}`"
                                          camera-controls
                                          auto-rotate
                                          rotation-per-second="20deg"
                                          shadow-intensity="1"
                                          exposure="1"
                                          loading="eager"
                                          interaction-prompt="auto"
                                          class="product-3d-viewer"
                                   />

                                   <img
                                          v-else-if="selectedProduct.image"
                                          :src="selectedProduct.image"
                                          :alt="selectedProduct.name"
                                   />

                                   <div v-else class="product-detail-placeholder">
                                          🍔
                                   </div>

                                   <div class="product-hero-top">
                                          <button
                                                 class="product-hero-button"
                                                 type="button"
                                                 @click="closeProduct"
                                                 aria-label="Voltar ao cardápio"
                                          >
                                                 <span class="material-symbols-rounded">arrow_back</span>
                                          </button>

                                          <strong>Detalhes</strong>

                                          <span class="product-hero-spacer"></span>
                                   </div>

                                   <div
                                          v-if="selectedProduct.modelUrl"
                                          class="model-3d-label"
                                   >
                                          <span class="material-symbols-rounded">3d_rotation</span>
                                          Arraste para girar · Pinça para zoom
                                   </div>

                                   <div v-else class="product-image-indicator">
                                          <span class="material-symbols-rounded">photo_camera</span>
                                          Produto
                                   </div>
                            </div>

                            <!-- PAINEL DE DETALHES -->
                            <div class="product-details-panel">
                                   <div class="product-details-scroll">

                                          <header class="product-detail-header">
                                                 <div class="product-detail-heading">
                                                        <div>
                                                               <span class="product-detail-eyebrow">SEU PEDIDO</span>
                                                               <h2>{{ selectedProduct.name }}</h2>
                                                        </div>

                                                        <strong class="product-detail-price">
                                                               {{ formatPrice(selectedProductPrice) }}
                                                        </strong>
                                                 </div>

                                                 <p
                                                        v-if="selectedProduct.description"
                                                        class="product-detail-description"
                                                 >
                                                        {{ selectedProduct.description }}
                                                 </p>
                                          </header>

                                          <!-- VARIANTES -->
                                          <section
                                                 v-if="productVariants.length"
                                                 class="product-option-section"
                                          >
                                                 <div class="product-section-heading">
                                                        <div>
                                                               <h3>Escolha uma opção</h3>
                                                               <p>Selecione o tamanho ou a versão desejada.</p>
                                                        </div>

                                                        <span class="option-required">Obrigatório</span>
                                                 </div>

                                                 <div class="product-variant-list">
                                                        <label
                                                               v-for="variant in productVariants"
                                                               :key="variant.id"
                                                               class="product-variant-option"
                                                               :class="{
                                                                      selected: selectedVariant?.id === variant.id
                                                               }"
                                                        >
                                                               <span class="custom-radio">
                                                                      <span></span>
                                                               </span>

                                                               <span class="variant-information">
                                                                      <strong>{{ variant.name }}</strong>
                                                                      <small>{{ formatPrice(variant.price) }}</small>
                                                               </span>

                                                               <input
                                                                      v-model="selectedVariant"
                                                                      type="radio"
                                                                      :value="variant"
                                                                      :aria-label="variant.name"
                                                               />
                                                        </label>
                                                 </div>
                                          </section>

                                          <!-- ADICIONAIS -->
                                          <section
                                                 v-if="productAddons.length"
                                                 class="product-option-section"
                                          >
                                                 <div class="product-section-heading">
                                                        <div>
                                                               <h3>Personalize seu pedido</h3>
                                                               <p>Adicione os acompanhamentos que desejar.</p>
                                                        </div>

                                                        <span class="option-optional">Opcional</span>
                                                 </div>

                                                 <div class="product-addon-list">
                                                        <div
                                                               v-for="addon in productAddons"
                                                               :key="addon.addonId"
                                                               class="product-addon-option"
                                                        >
                                                               <div class="addon-information">
                                                                      <strong>{{ addon.addon?.name }}</strong>

                                                                      <small :class="{ 'addon-included': addon.isIncluded }">
                                                                             {{
                                                                                    addon.isIncluded
                                                                                           ? 'Incluso no produto'
                                                                                           : `+ ${formatPrice(addon.price)}`
                                                                             }}
                                                                      </small>
                                                               </div>

                                                               <div class="addon-quantity-control">
                                                                      <button
                                                                             type="button"
                                                                             @click="updateAddon(addon, -1)"
                                                                             :disabled="!addonQuantity(addon.addonId)"
                                                                             :aria-label="`Remover ${addon.addon?.name}`"
                                                                      >
                                                                             <span class="material-symbols-rounded">remove</span>
                                                                      </button>

                                                                      <strong>
                                                                             {{ addonQuantity(addon.addonId) }}
                                                                      </strong>

                                                                      <button
                                                                             type="button"
                                                                             @click="updateAddon(addon, 1)"
                                                                             :disabled="addonQuantity(addon.addonId) >= (addon.maxQuantity || 99)"
                                                                             :aria-label="`Adicionar ${addon.addon?.name}`"
                                                                      >
                                                                             <span class="material-symbols-rounded">add</span>
                                                                      </button>
                                                               </div>
                                                        </div>
                                                 </div>
                                          </section>

                                          <!-- OBSERVAÇÕES -->
                                          <section class="product-option-section">
                                                 <div class="product-section-heading">
                                                        <div>
                                                               <h3>Alguma observação?</h3>
                                                               <p>Conte como você gostaria de receber seu pedido.</p>
                                                        </div>
                                                 </div>

                                                 <textarea
                                                        v-model="productNotes"
                                                        class="product-notes"
                                                        placeholder="Ex.: sem cebola, molho separado..."
                                                        rows="3"
                                                        maxlength="500"
                                                 ></textarea>
                                          </section>

                                          <!-- QUANTIDADE -->
                                          <section class="product-option-section product-quantity-section">
                                                 <div class="product-section-heading">
                                                        <div>
                                                               <h3>Quantidade</h3>
                                                               <p>Quantas unidades você deseja?</p>
                                                        </div>
                                                 </div>

                                                 <div class="product-main-quantity">
                                                        <button
                                                               type="button"
                                                               @click="productQuantity = Math.max(1, productQuantity - 1)"
                                                               aria-label="Diminuir quantidade"
                                                        >
                                                               <span class="material-symbols-rounded">remove</span>
                                                        </button>

                                                        <strong>{{ productQuantity }}</strong>

                                                        <button
                                                               type="button"
                                                               @click="productQuantity++"
                                                               aria-label="Aumentar quantidade"
                                                        >
                                                               <span class="material-symbols-rounded">add</span>
                                                        </button>
                                                 </div>
                                          </section>
                                   </div>

                                   <!-- RODAPÉ FIXO -->
                                   <footer class="product-detail-footer">
                                          <button
                                                 class="product-footer-cart"
                                                 type="button"
                                                 @click="closeProduct(); showCart = true"
                                                 aria-label="Abrir carrinho"
                                          >
                                                 <span class="material-symbols-rounded">shopping_bag</span>
                                          </button>

                                          <button
                                                 class="product-footer-buy"
                                                 type="button"
                                                 @click="addToCart"
                                          >
                                                 <span>Adicionar ao carrinho</span>
                                                 <strong>
                                                        {{ formatPrice(selectedProductPrice * productQuantity) }}
                                                 </strong>
                                          </button>
                                   </footer>
                            </div>
                     </section>
              </div>

              <!-- CARRINHO -->
              <div
                     v-if="showCart"
                     class="modal-overlay"
                     @click.self="showCart = false"
              >
                     <section class="cart-modal">
                            <div class="cart-header">
                                   <h2>Seu carrinho</h2>

                                   <button
                                          class="icon-button"
                                          @click="showCart = false"
                                          aria-label="Fechar"
                                   >
                                          <span class="material-symbols-rounded">close</span>
                                   </button>
                            </div>

                            <div v-if="!cart.length" class="empty-state">
                                   <span class="material-symbols-rounded">shopping_bag</span>
                                   <p>Seu carrinho está vazio.</p>
                            </div>

                            <div v-else class="cart-items">
                                   <div
                                          v-for="item in cart"
                                          :key="item.id"
                                          class="cart-item"
                                   >
                                          <div class="cart-item-info">
                                                 <strong>{{ item.name }}</strong>

                                                 <small v-if="item.variantName">
                                                        {{ item.variantName }}
                                                 </small>

                                                 <small
                                                        v-for="addon in item.addons"
                                                        :key="addon.addonId"
                                                 >
                                                        {{ addon.quantity }}x {{ addon.name }}
                                                 </small>

                                                 <small v-if="item.notes">
                                                        {{ item.notes }}
                                                 </small>

                                                 <strong>{{ formatPrice(item.total) }}</strong>
                                          </div>

                                          <div class="cart-item-actions">
                                                 <div class="quantity-control">
                                                        <button @click="changeCartQuantity(item.id, -1)">−</button>
                                                        <strong>{{ item.quantity }}</strong>
                                                        <button @click="changeCartQuantity(item.id, 1)">+</button>
                                                 </div>

                                                 <button
                                                        class="remove-item"
                                                        @click="removeCartItem(item.id)"
                                                 >
                                                        Remover
                                                 </button>
                                          </div>
                                   </div>
                            </div>

                            <div v-if="cart.length" class="cart-footer">
                                   <div class="cart-total">
                                          <span>Subtotal</span>
                                          <strong>{{ formatPrice(cartTotal) }}</strong>
                                   </div>

                                   <button class="confirm-product" @click="checkout">
                                          Continuar pedido
                                          <span class="material-symbols-rounded">arrow_forward</span>
                                   </button>
                            </div>
                     </section>
              </div>

              <!-- FINALIZAR PEDIDO -->
              <!-- Endereço, CEP, GPS e taxa de entrega são tratados dentro do CheckoutSheet. -->
              <CheckoutSheet
                     v-model:open="checkoutOpen"
                     :cart="cart"
                     :subtotal="cartTotal"
                     @placed="onOrderPlaced"
              />

              <!-- ACOMPANHAMENTO -->
              <OrderTracking
                     v-if="trackingOrderId"
                     :order-id="trackingOrderId"
                     :tracking-token="trackingToken"
                     :dark="isDark"
                     :store-whatsapp="store.whatsapp"
                     @close="closeTracking"
              />

              <!-- MENU LATERAL -->
              <div
                     v-if="menuOpen"
                     class="drawer-overlay"
                     @click.self="menuOpen = false"
              >
                     <aside
                            class="drawer"
                            role="dialog"
                            aria-label="Menu da loja"
                     >

                            <!-- CABEÇALHO -->
                            <div class="drawer-header">
                                   <div class="drawer-avatar">
                                          <span class="material-symbols-rounded filled">
                                                 restaurant
                                          </span>
                                   </div>

                                   <div class="drawer-user">
                                          <strong>Bem-vindo!</strong>

                                          <small>
                                                 O que deseja fazer?
                                          </small>
                                   </div>

                                   <button
                                          class="icon-button"
                                          @click="menuOpen = false"
                                          aria-label="Fechar menu"
                                   >
                                          <span class="material-symbols-rounded">
                                                 close
                                          </span>
                                   </button>
                            </div>

                            <!-- OPÇÕES -->
                            <nav class="drawer-list">
                                   <button
                                          v-for="item in menuItems"
                                          :key="item.id"
                                          @click="menuAction(item)"
                                   >
                                          <span class="material-symbols-rounded">
                                                 {{ item.icon }}
                                          </span>

                                          <span class="drawer-label">
                                                 {{ item.label }}
                                          </span>

                                          <span class="material-symbols-rounded chevron">
                                                 chevron_right
                                          </span>
                                   </button>
                            </nav>

                            <!-- RODAPÉ -->
                            <div class="drawer-footer">
                                   <button @click="toggleTheme">
                                          <span class="material-symbols-rounded">
                                                 {{ isDark ? 'light_mode' : 'dark_mode' }}
                                          </span>

                                          <span class="drawer-label">
                                                 {{ isDark ? 'Tema claro' : 'Tema escuro' }}
                                          </span>
                                   </button>
                            </div>

                     </aside>
              </div>

              <!-- TOAST -->
              <div v-if="toast" class="toast" role="status">
                     {{ toast }}
              </div>

       </main>
</template>
