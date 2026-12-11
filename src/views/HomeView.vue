<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import '@google/model-viewer'

import CheckoutSheet from '../components/CheckoutSheet.vue'
import LocationSheet from '../components/LocationSheet.vue'
import OrderTracking from '../components/OrderTracking.vue'
import { useAuth } from '../composables/useAuth'
import { useDelivery } from '../composables/useDelivery'
import api from '../services/api'

/* Dados da loja */
const store = {
       name: 'LancheSystem',
       tags: 'Lanches, Hambúrgueres, Porções',
       priceRange: '$$',
       rating: '4,7',
       reviews: '3,2 mil',
       time: '20–30 min',
       delivery: 'Entrega grátis',
       deliveryFee: 0,
       whatsapp: '5585988462790'
}

const products = ref([])
const categories = ref([])
const selectedCategory = ref('all')
const selectedProduct = ref(null)

const search = ref('')
const loading = ref(true)
const errorMessage = ref('')

const cart = ref([])
const showCart = ref(false)
const checkoutOpen = ref(false)

const productVariants = ref([])
const productAddons = ref([])
const selectedVariant = ref(null)
const selectedAddons = ref([])
const productQuantity = ref(1)
const productNotes = ref('')

/* Loja favorita */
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
       const data = { title: store.name, url: window.location.href }

       if (navigator.share) {
              try {
                     await navigator.share(data)
              } catch {
                     /* usuário cancelou */
              }
       } else {
              await navigator.clipboard?.writeText(data.url)
       }
}

/* Entrega e localização */
const {
       delivery,
       label: deliveryLabel,
       deliveryFee,
       deliveryZoneId,
       loadDeliveryZones
} = useDelivery()

const selectedDeliveryZoneId = computed(
       () => deliveryZoneId.value
)

const prefillAddress = computed(
       () => delivery.value || null
)
const locationOpen = ref(false)

watch(locationOpen, isOpen => {
       if (!isOpen) localStorage.setItem('lanchesystem-location-asked', '1')
})

/* Acompanhamento do pedido */
const trackingOrderId = ref(null)
const activeOrderId = ref(localStorage.getItem('lanchesystem-active-order'))

function openTracking(orderId) {
       if (orderId !== 'demo') {
              activeOrderId.value = String(orderId)
              localStorage.setItem('lanchesystem-active-order', String(orderId))
       }

       trackingOrderId.value = orderId
}

/* Menu lateral */
const menuOpen = ref(false)
const toast = ref('')
let toastTimer = null

const { user, isLoggedIn, loadUser, logout } = useAuth()

const menuItems = [
       { id: 'account', label: 'Minha conta', icon: 'person' },
       { id: 'orders', label: 'Meus pedidos', icon: 'receipt_long' },
       { id: 'addresses', label: 'Endereços', icon: 'location_on' },
       { id: 'about', label: 'Sobre a loja', icon: 'storefront' },
       { id: 'whatsapp', label: 'Falar com a loja', icon: 'chat' }
]

function showToast(message) {
       toast.value = message

       clearTimeout(toastTimer)
       toastTimer = setTimeout(() => (toast.value = ''), 3500)
}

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
       if (item.id === 'whatsapp') {
              menuOpen.value = false
              openWhatsapp()
              return
       }

       if (item.id === 'about') {
              showToast('Em breve: horário, endereço e formas de pagamento.')
              return
       }

       if (item.id === 'orders' && activeOrderId.value) {
              menuOpen.value = false
              openTracking(activeOrderId.value)
              return
       }

       if (!isLoggedIn.value) {
              showToast('Você cria sua conta ao finalizar o primeiro pedido.')
              return
       }

       showToast('Em breve.')
}

function onKeydown(event) {
       if (event.key === 'Escape') {
              menuOpen.value = false

              if (checkoutOpen.value) {
                     checkoutOpen.value = false
                     return
              }

              if (selectedProduct.value) closeProduct()
              if (showCart.value) showCart.value = false
       }
}

/* Navegação inferior */
const activeTab = ref('home')
const searchInput = ref(null)

const navItems = [
       { id: 'home', label: 'Início', icon: 'home' },
       { id: 'search', label: 'Buscar', icon: 'search' },
       { id: 'orders', label: 'Pedidos', icon: 'receipt_long' },
       { id: 'account', label: 'Conta', icon: 'person' }
]

function goToTab(item) {
       activeTab.value = item.id

       if (item.id === 'home') {
              window.scrollTo({ top: 0, behavior: 'smooth' })
              return
       }

       if (item.id === 'search') {
              searchInput.value?.scrollIntoView({
                     behavior: 'smooth',
                     block: 'center'
              })

              searchInput.value?.focus({ preventScroll: true })
              return
       }

       menuAction(item)
}

/* Tema */
const theme = ref(
       localStorage.getItem('lanchesystem-theme') || 'light'
)

const isDark = computed(() => theme.value === 'dark')

function toggleTheme() {
       theme.value = isDark.value ? 'light' : 'dark'
       localStorage.setItem('lanchesystem-theme', theme.value)
}

function formatPrice(value) {
       return Number(value || 0).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
       })
}

/* Produtos */
const featuredProducts = computed(() =>
       products.value.filter(product => product.isFeatured)
)

const tabs = computed(() => {
       const list = []

       if (featuredProducts.value.length) {
              list.push({ id: 'featured', name: 'Recomendados' })
       }

       list.push({ id: 'all', name: 'Todos' })

       categories.value.forEach(category => {
              list.push({ id: category.id, name: category.name })
       })

       return list
})

const filteredProducts = computed(() => {
       let result = products.value

       if (selectedCategory.value === 'featured') {
              result = result.filter(product => product.isFeatured)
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
       if (search.value) return 'Resultados da pesquisa'
       if (selectedCategory.value === 'featured') return 'Recomendados para você'
       if (selectedCategory.value === 'all') return 'Cardápio completo'

       return categories.value.find(
              category => category.id === selectedCategory.value
       )?.name
})

const cartQuantity = computed(() =>
       cart.value.reduce((total, item) => total + item.quantity, 0)
)

const cartTotal = computed(() =>
       cart.value.reduce((total, item) => total + item.total, 0)
)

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

              categories.value = [...categoryMap.values()]

              if (featuredProducts.value.length) {
                     selectedCategory.value = 'featured'
              }
       } catch (error) {
              console.error('Erro ao carregar produtos:', error)

              errorMessage.value =
                     'Não foi possível carregar o cardápio. Tente novamente.'
       } finally {
              loading.value = false
       }
}

/* Detalhes do produto */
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
                            Promise.resolve({ data: { data: [] } })
                     )
              }

              requests.push(
                     api.get(`/products/${product.id}/addons`)
              )

              const [variantsResponse, addonsResponse] =
                     await Promise.all(requests)

              productVariants.value = variantsResponse.data.data || []
              productAddons.value = addonsResponse.data.data || []

              if (productVariants.value.length) {
                     selectedVariant.value = productVariants.value[0]
              }
       } catch (error) {
              console.error('Erro ao carregar detalhes:', error)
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
       const next = Math.max(min, Math.min(max, current + amount))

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

                     if (!addon || addon.isIncluded) return total

                     return total + (
                            Number(addon.price || 0) * selected.quantity
                     )
              },
              0
       )

       return basePrice + addonsPrice
})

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
}

function removeCartItem(id) {
       cart.value = cart.value.filter(item => item.id !== id)
}

function changeCartQuantity(id, amount) {
       const item = cart.value.find(item => item.id === id)

       if (!item) return

       item.quantity = Math.max(1, item.quantity + amount)
       item.total = item.unitPrice * item.quantity
}

function selectTab(id) {
       selectedCategory.value = id
       search.value = ''
}

/* Checkout */
function checkout() {
       if (!cart.value.length) return

       showCart.value = false
       checkoutOpen.value = true
}

function onOrderPlaced(order) {
       checkoutOpen.value = false
       cart.value = []

       openTracking(order.id)
}

function onLogout() {
       logout()

       activeOrderId.value = null
       localStorage.removeItem('lanchesystem-active-order')

       menuOpen.value = false
       showToast('Você saiu da conta.')
}

onMounted(() => {
       loadProducts()
       loadUser()
       loadDeliveryZones()

       if (
              !delivery.value &&
              !localStorage.getItem('lanchesystem-location-asked')
       ) {
              setTimeout(() => (locationOpen.value = true), 700)
       }

       if (
              new URLSearchParams(window.location.search).get('demo') ===
              'tracking'
       ) {
              openTracking('demo')
       }

       window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
       window.removeEventListener('keydown', onKeydown)
       clearTimeout(toastTimer)
})
</script>

<template>
       <main class="client-app" :class="`theme-${theme}`">

              <!-- CAPA DA LOJA -->
              <header class="store-cover">
                     <div class="cover-actions">
                            <button class="round-button" aria-label="Abrir menu" @click="menuOpen = true">
                                   <span class="material-symbols-rounded">menu</span>
                            </button>

                            <div class="cover-actions-right">
                                   <button class="round-button" @click="shareStore" aria-label="Compartilhar">
                                          <span class="material-symbols-rounded">ios_share</span>
                                   </button>

                                   <button class="round-button favorite" :class="{ active: storeFavorite }"
                                          @click="toggleStoreFavorite"
                                          :aria-label="storeFavorite ? 'Remover dos favoritos' : 'Favoritar loja'">
                                          <span class="material-symbols-rounded" :class="{ filled: storeFavorite }">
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
                            {{ store.priceRange }} · {{ store.tags }}
                     </p>

                     <div class="store-meta">
                            <span class="rating">
                                   <span class="material-symbols-rounded filled">star</span>
                                   <strong>{{ store.rating }}</strong>
                                   <small>({{ store.reviews }})</small>
                            </span>

                            <span class="meta-divider"></span>
                            <span>{{ store.time }}</span>
                            <span class="meta-divider"></span>
                            <span class="free-delivery">{{ store.delivery }}</span>
                     </div>

                     <button class="delivery-pill" @click="locationOpen = true">
                            <span class="material-symbols-rounded filled">location_on</span>

                            <span class="pill-text">
                                   <small>{{ deliveryLabel.title }}</small>
                                   <strong>{{ deliveryLabel.text }}</strong>
                            </span>

                            <span class="pill-action">
                                   {{ delivery ? 'Alterar' : 'Escolher' }}
                                   <span class="material-symbols-rounded">chevron_right</span>
                            </span>
                     </button>

                     <div class="search-box">
                            <span class="material-symbols-rounded">search</span>

                            <input ref="searchInput" v-model="search" type="search"
                                   placeholder="Busque por pratos ou lanches" />
                     </div>
              </section>

              <!-- ABAS DE CATEGORIAS -->
              <nav class="menu-tabs" aria-label="Categorias do cardápio">
                     <div class="menu-tabs-inner">
                            <button v-for="tab in tabs" :key="tab.id" :class="{ active: selectedCategory === tab.id }"
                                   @click="selectTab(tab.id)">
                                   {{ tab.name }}
                            </button>
                     </div>
              </nav>

              <!-- PRODUTOS -->
              <section class="products-section">
                     <h2 class="section-title">{{ sectionTitle }}</h2>

                     <div v-if="loading" class="loading-list">
                            <div v-for="n in 4" :key="n" class="skeleton-card"></div>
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
                            <article v-for="product in filteredProducts" :key="product.id" class="product-card"
                                   role="button" tabindex="0" @click="openProduct(product)"
                                   @keydown.enter="openProduct(product)">
                                   <div class="product-image">
                                          <img v-if="product.image" :src="product.image" :alt="product.name"
                                                 loading="lazy" />
                                          <span v-else>🍔</span>
                                   </div>

                                   <div class="product-info">
                                          <strong>{{ product.name }}</strong>
                                          <p>{{ product.description }}</p>
                                          <span class="product-price">
                                                 {{ formatPrice(product.price) }}
                                          </span>
                                   </div>

                                   <button class="add-product" :aria-label="`Adicionar ${product.name}`"
                                          @click.stop="openProduct(product)">
                                          <span class="material-symbols-rounded">add</span>
                                   </button>
                            </article>
                     </div>
              </section>

              <!-- BARRA DO CARRINHO -->
              <button v-if="cartQuantity" class="floating-cart" @click="showCart = true">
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
                     <button v-for="item in navItems" :key="item.id" :class="{ active: activeTab === item.id }"
                            :aria-current="activeTab === item.id ? 'page' : undefined" @click="goToTab(item)">
                            <span class="material-symbols-rounded" :class="{ filled: activeTab === item.id }">
                                   {{ item.icon }}
                            </span>
                            <small>{{ item.label }}</small>
                     </button>
              </nav>

              <!-- DETALHES DO PRODUTO -->
              <div v-if="selectedProduct" class="modal-overlay product-detail-overlay" @click.self="closeProduct">
                     <section class="product-modal product-detail-modal" role="dialog" aria-modal="true"
                            :aria-label="`Detalhes de ${selectedProduct.name}`">
                            <!-- IMAGEM / MODELO 3D -->
                            <div class="product-detail-hero" :class="{ 'has-3d-model': selectedProduct.modelUrl }">
                                   <component v-if="selectedProduct.modelUrl" :is="'model-viewer'"
                                          :src="selectedProduct.modelUrl" :alt="`Modelo 3D de ${selectedProduct.name}`"
                                          camera-controls auto-rotate rotation-per-second="20deg" shadow-intensity="1"
                                          exposure="1" loading="eager" interaction-prompt="auto"
                                          class="product-3d-viewer" />

                                   <img v-else-if="selectedProduct.image" :src="selectedProduct.image"
                                          :alt="selectedProduct.name" />

                                   <div v-else class="product-detail-placeholder">
                                          🍔
                                   </div>

                                   <!-- CAMADA SUPERIOR -->
                                   <div class="product-hero-top">
                                          <button class="product-hero-button" type="button" @click="closeProduct"
                                                 aria-label="Voltar ao cardápio">
                                                 <span class="material-symbols-rounded">arrow_back</span>
                                          </button>

                                          <strong>Detalhes</strong>

                                          <span class="product-hero-spacer"></span>
                                   </div>

                                   <div v-if="selectedProduct.modelUrl" class="model-3d-label">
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

                                          <!-- CABEÇALHO DO PRODUTO -->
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

                                                 <p v-if="selectedProduct.description"
                                                        class="product-detail-description">
                                                        {{ selectedProduct.description }}
                                                 </p>
                                          </header>

                                          <!-- VARIANTES -->
                                          <section v-if="productVariants.length" class="product-option-section">
                                                 <div class="product-section-heading">
                                                        <div>
                                                               <h3>Escolha uma opção</h3>
                                                               <p>Selecione o tamanho ou a versão desejada.</p>
                                                        </div>

                                                        <span class="option-required">Obrigatório</span>
                                                 </div>

                                                 <div class="product-variant-list">
                                                        <label v-for="variant in productVariants" :key="variant.id"
                                                               class="product-variant-option" :class="{
                                                                      selected: selectedVariant?.id === variant.id
                                                               }">
                                                               <span class="custom-radio">
                                                                      <span></span>
                                                               </span>

                                                               <span class="variant-information">
                                                                      <strong>{{ variant.name }}</strong>
                                                                      <small>{{ formatPrice(variant.price) }}</small>
                                                               </span>

                                                               <input v-model="selectedVariant" type="radio"
                                                                      :value="variant" :aria-label="variant.name" />
                                                        </label>
                                                 </div>
                                          </section>

                                          <!-- ADICIONAIS -->
                                          <section v-if="productAddons.length" class="product-option-section">
                                                 <div class="product-section-heading">
                                                        <div>
                                                               <h3>Personalize seu pedido</h3>
                                                               <p>Adicione os acompanhamentos que desejar.</p>
                                                        </div>

                                                        <span class="option-optional">Opcional</span>
                                                 </div>

                                                 <div class="product-addon-list">
                                                        <div v-for="addon in productAddons" :key="addon.addonId"
                                                               class="product-addon-option">
                                                               <div class="addon-information">
                                                                      <strong>{{ addon.addon?.name }}</strong>

                                                                      <small
                                                                             :class="{ 'addon-included': addon.isIncluded }">
                                                                             {{
                                                                                    addon.isIncluded
                                                                                           ? 'Incluso no produto'
                                                                                           : `+ ${formatPrice(addon.price)}`
                                                                             }}
                                                                      </small>
                                                               </div>

                                                               <div class="addon-quantity-control">
                                                                      <button type="button"
                                                                             @click="updateAddon(addon, -1)"
                                                                             :disabled="!addonQuantity(addon.addonId)"
                                                                             :aria-label="`Remover ${addon.addon?.name}`">
                                                                             <span
                                                                                    class="material-symbols-rounded">remove</span>
                                                                      </button>

                                                                      <strong>{{ addonQuantity(addon.addonId)
                                                                      }}</strong>

                                                                      <button type="button"
                                                                             @click="updateAddon(addon, 1)" :disabled="addonQuantity(addon.addonId) >=
                                                                                    (addon.maxQuantity || 99)
                                                                                    "
                                                                             :aria-label="`Adicionar ${addon.addon?.name}`">
                                                                             <span
                                                                                    class="material-symbols-rounded">add</span>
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

                                                 <textarea v-model="productNotes" class="product-notes"
                                                        placeholder="Ex.: sem cebola, molho separado..." rows="3"
                                                        maxlength="500"></textarea>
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
                                                        <button type="button" @click="
                                                               productQuantity = Math.max(1, productQuantity - 1)
                                                               " aria-label="Diminuir quantidade">
                                                               <span class="material-symbols-rounded">remove</span>
                                                        </button>

                                                        <strong>{{ productQuantity }}</strong>

                                                        <button type="button" @click="productQuantity++"
                                                               aria-label="Aumentar quantidade">
                                                               <span class="material-symbols-rounded">add</span>
                                                        </button>
                                                 </div>
                                          </section>
                                   </div>

                                   <!-- RODAPÉ FIXO -->
                                   <footer class="product-detail-footer">
                                          <button class="product-footer-cart" type="button"
                                                 @click="closeProduct(); showCart = true" aria-label="Abrir carrinho">
                                                 <span class="material-symbols-rounded">shopping_bag</span>
                                          </button>

                                          <button class="product-footer-buy" type="button" @click="addToCart">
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
              <div v-if="showCart" class="modal-overlay" @click.self="showCart = false">
                     <section class="cart-modal">
                            <div class="cart-header">
                                   <h2>Seu carrinho</h2>

                                   <button class="icon-button" @click="showCart = false" aria-label="Fechar">
                                          <span class="material-symbols-rounded">close</span>
                                   </button>
                            </div>

                            <div v-if="!cart.length" class="empty-state">
                                   <span class="material-symbols-rounded">shopping_bag</span>
                                   <p>Seu carrinho está vazio.</p>
                            </div>

                            <div v-else class="cart-items">
                                   <div v-for="item in cart" :key="item.id" class="cart-item">
                                          <div class="cart-item-info">
                                                 <strong>{{ item.name }}</strong>

                                                 <small v-if="item.variantName">
                                                        {{ item.variantName }}
                                                 </small>

                                                 <small v-for="addon in item.addons" :key="addon.addonId">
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

                                                 <button class="remove-item" @click="removeCartItem(item.id)">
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
              <CheckoutSheet v-model:open="checkoutOpen" :cart="cart" :subtotal="cartTotal" :delivery-fee="deliveryFee"
                     :delivery-zone-id="selectedDeliveryZoneId" :prefill-address="prefillAddress"
                     @placed="onOrderPlaced" />

              <LocationSheet v-model:open="locationOpen" />

              <OrderTracking v-if="trackingOrderId" :order-id="trackingOrderId" :dark="isDark"
                     :store-whatsapp="store.whatsapp" @close="trackingOrderId = null" />

              <!-- MENU LATERAL -->
              <div v-if="menuOpen" class="drawer-overlay" @click.self="menuOpen = false">
                     <aside class="drawer" role="dialog" aria-label="Menu">
                            <div class="drawer-header">
                                   <div class="drawer-avatar">
                                          <span class="material-symbols-rounded filled">person</span>
                                   </div>

                                   <div class="drawer-user">
                                          <strong>
                                                 {{ user?.name ? `Olá, ${user.name}` : 'Olá, visitante' }}
                                          </strong>

                                          <small>
                                                 {{
                                                        isLoggedIn
                                                               ? 'Seus dados ficam salvos aqui.'
                                                               : 'Você cria sua conta ao fazer o primeiro pedido.'
                                                 }}
                                          </small>
                                   </div>

                                   <button class="icon-button" @click="menuOpen = false" aria-label="Fechar menu">
                                          <span class="material-symbols-rounded">close</span>
                                   </button>
                            </div>

                            <nav class="drawer-list">
                                   <button v-for="item in menuItems" :key="item.id" @click="menuAction(item)">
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

                            <div class="drawer-footer">
                                   <button @click="toggleTheme">
                                          <span class="material-symbols-rounded">
                                                 {{ isDark ? 'light_mode' : 'dark_mode' }}
                                          </span>

                                          <span class="drawer-label">
                                                 {{ isDark ? 'Tema claro' : 'Tema escuro' }}
                                          </span>
                                   </button>

                                   <button v-if="isLoggedIn" @click="onLogout">
                                          <span class="material-symbols-rounded">logout</span>

                                          <span class="drawer-label">Sair da conta</span>
                                   </button>
                            </div>
                     </aside>
              </div>

              <div v-if="toast" class="toast" role="status">
                     {{ toast }}
              </div>

       </main>
</template>
