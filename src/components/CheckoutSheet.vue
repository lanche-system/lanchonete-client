<script setup>
import { computed, reactive, ref, watch, onMounted } from 'vue'
import Swal from 'sweetalert2'
import 'sweetalert2/dist/sweetalert2.min.css'
import api from '../services/api'

const props = defineProps({
       open: {
              type: Boolean,
              default: false
       },

       cart: {
              type: Array,
              default: () => []
       },

       subtotal: {
              type: Number,
              default: 0
       },

       deliveryFee: {
              type: Number,
              default: 0
       },

       deliveryZoneId: {
              type: String,
              default: ''
       },

       prefillAddress: {
              type: Object,
              default: null
       },

       dark: {
              type: Boolean,
              default: false
       }
})

const emit = defineEmits([
       'update:open',
       'placed'
])

const stepIds = [
       'customer',
       'address',
       'payment',
       'review'
]

const stepTitles = {
       customer: 'Seus dados',
       address: 'Entrega',
       payment: 'Pagamento',
       review: 'Revisão'
}

const step = ref(0)
const current = computed(() => stepIds[step.value])

const sending = ref(false)
const error = ref('')

const deliveryZones = ref([])
const zonesLoading = ref(false)
const zonesError = ref('')

const customer = reactive({
       name: '',
       phone: ''
})

const form = reactive({
       type: 'delivery',

       street: '',
       number: '',
       complement: '',
       district: '',
       city: '',
       state: 'CE',
       zipCode: '',
       reference: '',

       deliveryZoneId: '',

       payment: 'pix',
       changeFor: ''
})

const paymentOptions = [
       {
              id: 'pix',
              label: 'Pix',
              hint: 'Pague pelo aplicativo do seu banco',
              icon: 'pix'
       },
       {
              id: 'card',
              label: 'Cartão na entrega',
              hint: 'Débito ou crédito na maquininha',
              icon: 'credit_card'
       },
       {
              id: 'cash',
              label: 'Dinheiro',
              hint: 'Pague ao receber',
              icon: 'payments'
       }
]

function formatPrice(value) {
       return Number(value || 0).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
       })
}

function onlyDigits(value) {
       return String(value || '').replace(/\D/g, '')
}

function maskPhone(value) {
       const digits = onlyDigits(value).slice(0, 11)

       if (digits.length <= 2) return digits

       if (digits.length <= 7) {
              return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
       }

       return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

// ==========================================
// REGIÕES DE ENTREGA
// ==========================================

async function loadDeliveryZones() {
       zonesLoading.value = true
       zonesError.value = ''

       try {
              const { data } = await api.get('/delivery-zones/public')

              deliveryZones.value = Array.isArray(data.data)
                     ? data.data
                     : []

              if (form.deliveryZoneId) {
                     const exists = deliveryZones.value.some(
                            zone => zone.id === form.deliveryZoneId
                     )

                     if (!exists) {
                            form.deliveryZoneId = ''
                            form.district = ''
                            form.city = ''
                     } else {
                            selectDeliveryZone(form.deliveryZoneId)
                     }
              }
       } catch (err) {
              console.error('Erro ao carregar regiões:', err)

              zonesError.value =
                     err?.response?.data?.message ||
                     'Não foi possível carregar os bairros disponíveis.'
       } finally {
              zonesLoading.value = false
       }
}

function selectDeliveryZone(zoneId) {
       const zone = deliveryZones.value.find(
              item => item.id === zoneId
       )

       form.deliveryZoneId = zone?.id || ''
       form.district = zone?.neighborhood || ''
       form.city = zone?.city || ''
}

const selectedZone = computed(() => {
       return deliveryZones.value.find(
              zone => zone.id === form.deliveryZoneId
       ) || null
})

const fee = computed(() => {
       if (form.type !== 'delivery') return 0

       return Number(
              selectedZone.value?.fee ??
              props.deliveryFee ??
              0
       )
})

const total = computed(() => {
       return Number(props.subtotal || 0) + fee.value
})

onMounted(() => {
       loadDeliveryZones()
})

// ==========================================
// ENDEREÇO
// ==========================================

function applyPrefillAddress() {
       const address = props.prefillAddress

       if (!address) return

       form.street = address.street || ''
       form.number = address.number || ''
       form.complement = address.complement || ''
       form.zipCode = address.zipCode || ''
       form.reference = address.reference || ''
       form.state = address.state || 'CE'

       const savedZoneId =
              address.deliveryZoneId ||
              props.deliveryZoneId ||
              ''

       const savedZone = deliveryZones.value.find(
              zone => zone.id === savedZoneId
       )

       if (savedZone) {
              selectDeliveryZone(savedZone.id)
       } else {
              form.deliveryZoneId = ''
              form.district = ''
              form.city = ''
       }
}

watch(
       () => props.open,
       async isOpen => {
              if (!isOpen) return

              step.value = 0
              error.value = ''

              customer.name = ''
              customer.phone = ''

              form.type =
                     props.prefillAddress?.mode === 'pickup'
                            ? 'pickup'
                            : 'delivery'

              form.street = ''
              form.number = ''
              form.complement = ''
              form.district = ''
              form.city = ''
              form.state = 'CE'
              form.zipCode = ''
              form.reference = ''
              form.deliveryZoneId = ''

              form.payment = 'pix'
              form.changeFor = ''

              if (!deliveryZones.value.length) {
                     await loadDeliveryZones()
              }

              applyPrefillAddress()
       }
)

// ==========================================
// VALIDAÇÕES
// ==========================================

function validate(id) {
       if (id === 'customer') {
              if (customer.name.trim().length < 2) {
                     return 'Informe seu nome.'
              }

              if (![10, 11].includes(onlyDigits(customer.phone).length)) {
                     return 'Informe um WhatsApp válido com DDD.'
              }
       }

       if (id === 'address' && form.type === 'delivery') {
              if (!form.street.trim()) {
                     return 'Informe a rua.'
              }

              if (!form.number.trim()) {
                     return 'Informe o número ou digite "s/n".'
              }

              if (!form.deliveryZoneId) {
                     return 'Selecione um bairro disponível para entrega.'
              }

              if (!selectedZone.value) {
                     return 'A região selecionada não está mais disponível. Escolha outra.'
              }
       }

       if (
              id === 'payment' &&
              form.payment === 'cash' &&
              form.changeFor
       ) {
              const received = Number(form.changeFor)

              if (!Number.isFinite(received) || received < total.value) {
                     return `O valor precisa ser igual ou maior que ${formatPrice(total.value)}.`
              }
       }

       return ''
}

function next() {
       error.value = validate(current.value)

       if (error.value) return

       if (step.value < stepIds.length - 1) {
              step.value++
       }
}

function back() {
       error.value = ''

       if (step.value === 0) {
              close()
              return
       }

       step.value--
}

function close() {
       if (sending.value) return

       emit('update:open', false)
}

// ==========================================
// PAGAMENTO
// ==========================================

function getPaymentMethod() {
       const methods = {
              pix: 'PIX',
              card: 'CREDIT_CARD',
              cash: 'CASH'
       }

       return methods[form.payment]
}

// ==========================================
// MONTAGEM DO PEDIDO
// ==========================================

function buildPayload() {
       const isDelivery = form.type === 'delivery'

       const address = isDelivery
              ? {
                     street: form.street.trim(),
                     number: form.number.trim(),
                     complement: form.complement.trim() || null,
                     neighborhood: form.district,
                     city: form.city,
                     state: form.state.trim() || null,
                     zipCode: onlyDigits(form.zipCode) || null,
                     reference: form.reference.trim() || null
              }
              : undefined

       return {
              customer: {
                     name: customer.name.trim(),
                     phone: onlyDigits(customer.phone)
              },

              fulfillment: isDelivery
                     ? 'DELIVERY'
                     : 'PICKUP',

              ...(isDelivery
                     ? {
                            address,
                            deliveryZoneId: form.deliveryZoneId
                     }
                     : {}),

              payment: {
                     method: getPaymentMethod(),

                     cashReceived:
                            form.payment === 'cash' && form.changeFor
                                   ? Number(form.changeFor)
                                   : null
              },

              items: props.cart.map(item => ({
                     ...(item.productId
                            ? { productId: item.productId }
                            : {}),

                     ...(item.comboId
                            ? { comboId: item.comboId }
                            : {}),

                     ...(item.variantId
                            ? { variantId: item.variantId }
                            : {}),

                     quantity: Number(item.quantity),

                     observations: item.notes || item.observations || null,

                     addons: (item.addons ?? []).map(addon => ({
                            addonId: addon.addonId,
                            quantity: Number(addon.quantity)
                     }))
              }))
       }
}

// ==========================================
// IDENTIFICAÇÃO DE ERROS DE FUNCIONAMENTO
// ==========================================

function isStoreClosedError(status, message) {
       const normalizedMessage = String(message || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase()

       const storeMessages = [
              'aceita encomendas',
              'funciona hoje das',
              'nao estamos recebendo pedidos',
              'temporariamente sem receber pedidos',
              'nao funciona hoje',
              'horarios de funcionamento nao configurados',
              'pedidos temporariamente indisponiveis',
              'loja fechada',
              'nao estara recebendo pedidos',
              'nao esta aceitando pedidos agendados'
       ]

       return (
              status === 403 ||
              storeMessages.some(text =>
                     normalizedMessage.includes(text)
              )
       )
}

// ==========================================
// ALERTAS
// ==========================================

async function showStoreClosedAlert(message) {
       await Swal.fire({
              icon: 'info',
              title: 'Ainda não estamos atendendo!',
              text: message ||
                     'A loja aceita encomendas hoje das 16:30 às 23:00.',
              confirmButtonText: 'Entendi',
              confirmButtonColor: '#16a34a',
              allowOutsideClick: true,
              customClass: {
                     popup: 'lanchesystem-swal'
              }
       })
}

async function showOrderError(message) {
       await Swal.fire({
              icon: 'error',
              title: 'Não foi possível realizar o pedido',
              text: message ||
                     'Ocorreu um erro inesperado. Tente novamente.',
              confirmButtonText: 'Fechar',
              confirmButtonColor: '#16a34a'
       })
}

// ==========================================
// ENVIAR PEDIDO
// ==========================================

async function submit() {
       if (sending.value) return

       if (!props.cart.length) {
              error.value = 'Seu carrinho está vazio.'
              return
       }

       if (
              form.type === 'delivery' &&
              !form.deliveryZoneId
       ) {
              step.value = 1
              error.value = 'Selecione um bairro disponível para entrega.'
              return
       }

       for (const [index, id] of stepIds.entries()) {
              const validationMessage = validate(id)

              if (validationMessage) {
                     step.value = index
                     error.value = validationMessage
                     return
              }
       }

       sending.value = true
       error.value = ''

       try {
              const payload = buildPayload()

              const { data } = await api.post(
                     '/orders/public',
                     payload
              )

              const order = data.data || data

              if (!order.id || !order.trackingToken) {
                     throw new Error(
                            'O servidor não retornou os dados de acompanhamento do pedido.'
                     )
              }

              localStorage.setItem(
                     'lanchesystem-active-order-token',
                     order.trackingToken
              )

              localStorage.setItem(
                     'lanchesystem-active-order',
                     order.id
              )

              emit('placed', {
                     id: order.id,
                     orderNumber: order.orderNumber,
                     trackingToken: order.trackingToken,
                     customerName: customer.name.trim()
              })

              emit('update:open', false)

       } catch (err) {
              console.error('Erro ao criar pedido:', err)

              const status = err?.response?.status

              const responseData = err?.response?.data

              const message =
                     responseData?.message ||
                     responseData?.error ||
                     err?.message ||
                     'Ocorreu um erro inesperado.'

              if (isStoreClosedError(status, message)) {
                     await showStoreClosedAlert(message)
                     return
              }

              await showOrderError(message)

       } finally {
              sending.value = false
       }
}
</script>

<template>
       <div v-if="open" class="checkout-overlay" :class="{ dark }" @click.self="close">
              <section class="checkout-sheet" role="dialog" aria-modal="true" aria-label="Finalizar pedido">

                     <!-- CABEÇALHO -->

                     <header class="checkout-header">
                            <button class="checkout-icon" type="button" :aria-label="step === 0 ? 'Fechar' : 'Voltar'"
                                   @click="back">
                                   <span class="material-symbols-rounded">
                                          {{ step === 0 ? 'close' : 'arrow_back' }}
                                   </span>
                            </button>

                            <div class="checkout-title">
                                   <strong>{{ stepTitles[current] }}</strong>
                                   <small>
                                          Etapa {{ step + 1 }} de {{ stepIds.length }}
                                   </small>
                            </div>

                            <span class="checkout-icon placeholder"></span>
                     </header>

                     <!-- PROGRESSO -->

                     <div class="checkout-progress" aria-hidden="true">
                            <span v-for="(id, index) in stepIds" :key="id" :class="{ done: index <= step }"></span>
                     </div>

                     <div class="checkout-body">

                            <!-- CLIENTE -->

                            <div v-if="current === 'customer'" class="checkout-fields">
                                   <p class="checkout-lead">
                                          Para enviar seu pedido, precisamos apenas
                                          do seu nome e WhatsApp. Não é necessário
                                          criar conta ou senha.
                                   </p>

                                   <label class="field">
                                          <span>Seu nome</span>

                                          <input v-model="customer.name" type="text" autocomplete="name"
                                                 placeholder="Como podemos te chamar?" />
                                   </label>

                                   <label class="field">
                                          <span>WhatsApp</span>

                                          <input :value="customer.phone" type="tel" inputmode="tel" autocomplete="tel"
                                                 placeholder="(85) 90000-0000"
                                                 @input="customer.phone = maskPhone($event.target.value)" />
                                   </label>

                                   <p class="checkout-hint">
                                          Usaremos seu WhatsApp para identificação
                                          do pedido e contato, se necessário.
                                   </p>
                            </div>

                            <!-- ENDEREÇO -->

                            <div v-else-if="current === 'address'" class="checkout-fields">
                                   <p class="checkout-lead">
                                          Como você deseja receber seu pedido?
                                   </p>

                                   <div class="segmented" role="radiogroup" aria-label="Forma de recebimento">
                                          <button type="button" role="radio" :aria-checked="form.type === 'delivery'"
                                                 :class="{ active: form.type === 'delivery' }"
                                                 @click="form.type = 'delivery'; error = ''">
                                                 <span class="material-symbols-rounded">
                                                        two_wheeler
                                                 </span>
                                                 Entrega
                                          </button>

                                          <button type="button" role="radio" :aria-checked="form.type === 'pickup'"
                                                 :class="{ active: form.type === 'pickup' }"
                                                 @click="form.type = 'pickup'; error = ''">
                                                 <span class="material-symbols-rounded">
                                                        storefront
                                                 </span>
                                                 Retirar na loja
                                          </button>
                                   </div>

                                   <template v-if="form.type === 'delivery'">
                                          <label class="field">
                                                 <span>Rua</span>

                                                 <input v-model="form.street" type="text" autocomplete="address-line1"
                                                        placeholder="Nome da rua" />
                                          </label>

                                          <div class="field-row">
                                                 <label class="field small">
                                                        <span>Número</span>

                                                        <input v-model="form.number" type="text" placeholder="Nº" />
                                                 </label>

                                                 <label class="field">
                                                        <span>Bairro</span>

                                                        <select :value="form.deliveryZoneId"
                                                               :disabled="zonesLoading || !deliveryZones.length"
                                                               @change="selectDeliveryZone($event.target.value)">
                                                               <option value="">
                                                                      {{
                                                                             zonesLoading
                                                                                    ? 'Carregando bairros...'
                                                                                    : 'Selecione seu bairro'
                                                                      }}
                                                               </option>

                                                               <option v-for="zone in deliveryZones" :key="zone.id"
                                                                      :value="zone.id">
                                                                      {{ zone.neighborhood }} — {{ zone.city }}
                                                               </option>
                                                        </select>
                                                 </label>
                                          </div>

                                          <p v-if="zonesError" class="checkout-error" role="alert">
                                                 {{ zonesError }}
                                          </p>

                                          <p v-else-if="!zonesLoading && !deliveryZones.length" class="checkout-hint">
                                                 Nenhuma região de entrega está disponível no momento.
                                          </p>

                                          <div v-if="selectedZone" class="selected-zone">
                                                 <div>
                                                        <strong>{{ selectedZone.name }}</strong>
                                                        <small>
                                                               {{ selectedZone.neighborhood }} — {{ selectedZone.city }}
                                                        </small>
                                                 </div>

                                                 <strong>
                                                        {{ formatPrice(selectedZone.fee) }}
                                                 </strong>
                                          </div>

                                          <label class="field">
                                                 <span>Complemento (opcional)</span>

                                                 <input v-model="form.complement" type="text"
                                                        placeholder="Apartamento, bloco, casa..." />
                                          </label>

                                          <label class="field">
                                                 <span>Estado</span>

                                                 <input v-model="form.state" type="text" maxlength="2"
                                                        placeholder="UF" />
                                          </label>

                                          <label class="field">
                                                 <span>CEP (opcional)</span>

                                                 <input v-model="form.zipCode" type="text" inputmode="numeric"
                                                        placeholder="00000-000" />
                                          </label>

                                          <label class="field">
                                                 <span>Ponto de referência (opcional)</span>

                                                 <input v-model="form.reference" type="text"
                                                        placeholder="Ex.: portão azul, ao lado da padaria" />
                                          </label>
                                   </template>

                                   <p v-else class="checkout-lead">
                                          Você retira o pedido no balcão.
                                          Avisaremos quando estiver pronto.
                                   </p>
                            </div>

                            <!-- PAGAMENTO -->

                            <div v-else-if="current === 'payment'" class="checkout-fields">
                                   <p class="checkout-lead">
                                          Escolha como deseja pagar.
                                   </p>

                                   <label v-for="option in paymentOptions" :key="option.id" class="pay-option" :class="{
                                          selected: form.payment === option.id
                                   }">
                                          <span class="material-symbols-rounded">
                                                 {{ option.icon }}
                                          </span>

                                          <span class="pay-text">
                                                 <strong>{{ option.label }}</strong>
                                                 <small>{{ option.hint }}</small>
                                          </span>

                                          <input v-model="form.payment" type="radio" name="payment"
                                                 :value="option.id" />
                                   </label>

                                   <label v-if="form.payment === 'cash'" class="field">
                                          <span>Troco para quanto? (opcional)</span>

                                          <input v-model="form.changeFor" type="number" inputmode="decimal" min="0"
                                                 step="0.01" placeholder="Ex.: 50" />
                                   </label>
                            </div>

                            <!-- REVISÃO -->

                            <div v-else class="checkout-review">
                                   <ul class="review-items">
                                          <li v-for="(item, index) in cart" :key="item.id || index">
                                                 <span>
                                                        {{ item.quantity }}x {{ item.name }}

                                                        <small v-if="item.variantName">
                                                               {{ item.variantName }}
                                                        </small>

                                                        <small v-for="addon in item.addons || []" :key="addon.addonId">
                                                               {{ addon.quantity }}x {{ addon.name }}
                                                        </small>

                                                        <small v-if="item.notes">
                                                               Obs.: {{ item.notes }}
                                                        </small>
                                                 </span>

                                                 <strong>
                                                        {{ formatPrice(item.total) }}
                                                 </strong>
                                          </li>
                                   </ul>

                                   <dl class="review-info">
                                          <div>
                                                 <dt>Cliente</dt>
                                                 <dd>
                                                        {{ customer.name }} ·
                                                        {{ maskPhone(customer.phone) }}
                                                 </dd>
                                          </div>

                                          <div>
                                                 <dt>Entregar em</dt>

                                                 <dd v-if="form.type === 'delivery'">
                                                        {{ form.street }}, {{ form.number }}

                                                        <span v-if="form.complement">
                                                               · {{ form.complement }}
                                                        </span>

                                                        · {{ form.district }}
                                                        · {{ form.city }}
                                                 </dd>

                                                 <dd v-else>
                                                        Retirada na loja
                                                 </dd>
                                          </div>

                                          <div v-if="form.type === 'delivery'">
                                                 <dt>Região de entrega</dt>
                                                 <dd>
                                                        {{ selectedZone?.name || form.district }}
                                                        — {{ form.city }}
                                                 </dd>
                                          </div>

                                          <div>
                                                 <dt>Pagamento</dt>

                                                 <dd>
                                                        {{
                                                               paymentOptions.find(
                                                                      option => option.id === form.payment
                                                               )?.label
                                                        }}

                                                        <template v-if="form.payment === 'cash' && form.changeFor">
                                                               · troco para
                                                               {{ formatPrice(form.changeFor) }}
                                                        </template>
                                                 </dd>
                                          </div>
                                   </dl>

                                   <div class="review-totals">
                                          <div>
                                                 <span>Subtotal</span>
                                                 <span>{{ formatPrice(subtotal) }}</span>
                                          </div>

                                          <div>
                                                 <span>Entrega</span>
                                                 <span>
                                                        {{ fee ? formatPrice(fee) : 'Grátis' }}
                                                 </span>
                                          </div>

                                          <div class="grand">
                                                 <strong>Total</strong>
                                                 <strong>{{ formatPrice(total) }}</strong>
                                          </div>
                                   </div>
                            </div>

                            <!-- ERRO DE VALIDAÇÃO LOCAL -->

                            <p v-if="error" class="checkout-error" role="alert">
                                   {{ error }}
                            </p>
                     </div>

                     <!-- RODAPÉ -->

                     <footer class="checkout-footer">
                            <button v-if="current !== 'review'" class="checkout-primary" type="button"
                                   :disabled="sending" @click="next">
                                   Continuar
                            </button>

                            <button v-else class="checkout-primary" type="button" :disabled="sending" @click="submit">
                                   {{
                                          sending
                                                 ? 'Enviando pedido…'
                                                 : `Enviar pedido · ${formatPrice(total)}`
                                   }}
                            </button>
                     </footer>
              </section>
       </div>
</template>

<style scoped>
.checkout-overlay {
       --c-bg: #fff;
       --c-text: #1d1d1f;
       --c-muted: #6e6e73;
       --c-line: #e5e5ea;
       --c-field: #f5f5f7;
       --c-accent: var(--primary, #ea1d2c);
       --c-error: #d92d20;

       position: fixed;
       inset: 0;
       z-index: 80;
       display: flex;
       align-items: flex-end;
       justify-content: center;
       background: rgba(0, 0, 0, 0.5);
}

.checkout-overlay.dark {
       --c-bg: #1c1c1e;
       --c-text: #f5f5f7;
       --c-muted: #a1a1a6;
       --c-line: #38383a;
       --c-field: #2c2c2e;
}

.checkout-sheet {
       display: flex;
       flex-direction: column;
       width: 100%;
       max-width: 560px;
       height: min(92dvh, 760px);
       background: var(--c-bg);
       color: var(--c-text);
       border-radius: 24px 24px 0 0;
       overflow: hidden;
       animation: sheet-up 0.22s ease-out;
}

@keyframes sheet-up {
       from {
              transform: translateY(24px);
              opacity: 0;
       }
}

@media (prefers-reduced-motion: reduce) {
       .checkout-sheet {
              animation: none;
       }
}

.checkout-header {
       display: flex;
       align-items: center;
       justify-content: space-between;
       padding: 14px 16px 8px;
}

.checkout-title {
       display: grid;
       text-align: center;
}

.checkout-title small {
       color: var(--c-muted);
}

.checkout-icon {
       display: grid;
       place-items: center;
       width: 40px;
       height: 40px;
       border: 0;
       border-radius: 50%;
       background: var(--c-field);
       color: inherit;
       cursor: pointer;
}

.checkout-icon.placeholder {
       visibility: hidden;
}

.checkout-progress {
       display: flex;
       gap: 6px;
       padding: 0 16px 12px;
}

.checkout-progress span {
       flex: 1;
       height: 4px;
       border-radius: 4px;
       background: var(--c-line);
}

.checkout-progress span.done {
       background: var(--c-accent);
}

.checkout-body {
       flex: 1;
       overflow-y: auto;
       padding: 8px 16px 16px;
}

.checkout-fields {
       display: grid;
       gap: 14px;
}

.checkout-lead {
       margin: 0;
       color: var(--c-muted);
       line-height: 1.45;
}

.checkout-hint {
       margin: 0;
       color: var(--c-muted);
       font-size: 0.85rem;
       line-height: 1.45;
}

.field {
       display: grid;
       gap: 6px;
       flex: 1;
       min-width: 0;
}

.field.small {
       flex: 0 0 96px;
}

.field>span {
       font-size: 0.85rem;
       font-weight: 600;
}

.field input,
.field select {
       width: 100%;
       box-sizing: border-box;
       height: 48px;
       padding: 0 14px;
       border: 1px solid transparent;
       border-radius: 12px;
       background: var(--c-field);
       color: inherit;
       font: inherit;
}

.field select {
       cursor: pointer;
}

.field input:focus-visible,
.field select:focus-visible {
       outline: 2px solid var(--c-accent);
       outline-offset: 1px;
}

.field select:disabled {
       opacity: 0.6;
       cursor: wait;
}

.field-row {
       display: flex;
       gap: 10px;
}

.selected-zone {
       display: flex;
       align-items: center;
       justify-content: space-between;
       gap: 12px;
       padding: 12px 14px;
       border: 1px solid var(--c-line);
       border-radius: 12px;
       background: var(--c-field);
}

.selected-zone div {
       display: grid;
       gap: 3px;
}

.selected-zone small {
       color: var(--c-muted);
       font-size: 0.8rem;
}

.segmented {
       display: grid;
       grid-template-columns: 1fr 1fr;
       gap: 6px;
       padding: 4px;
       border-radius: 14px;
       background: var(--c-field);
}

.segmented button {
       display: flex;
       align-items: center;
       justify-content: center;
       gap: 6px;
       height: 44px;
       border: 0;
       border-radius: 10px;
       background: transparent;
       color: var(--c-muted);
       font: inherit;
       font-weight: 600;
       cursor: pointer;
}

.segmented button.active {
       background: var(--c-bg);
       color: var(--c-text);
       box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
}

.pay-option {
       display: flex;
       align-items: center;
       gap: 12px;
       padding: 14px;
       border: 1.5px solid var(--c-line);
       border-radius: 14px;
       cursor: pointer;
}

.pay-option.selected {
       border-color: var(--c-accent);
}

.pay-option input {
       margin-left: auto;
       accent-color: var(--c-accent);
}

.pay-text {
       display: grid;
}

.pay-text small {
       color: var(--c-muted);
}

.review-items {
       display: grid;
       gap: 12px;
       margin: 0;
       padding: 0 0 14px;
       list-style: none;
       border-bottom: 1px solid var(--c-line);
}

.review-items li {
       display: flex;
       justify-content: space-between;
       gap: 12px;
}

.review-items small {
       display: block;
       color: var(--c-muted);
}

.review-info {
       display: grid;
       gap: 12px;
       margin: 14px 0;
       padding-bottom: 14px;
       border-bottom: 1px solid var(--c-line);
}

.review-info dt {
       color: var(--c-muted);
       font-size: 0.85rem;
}

.review-info dd {
       margin: 2px 0 0;
       font-weight: 600;
}

.review-totals {
       display: grid;
       gap: 8px;
}

.review-totals div {
       display: flex;
       justify-content: space-between;
}

.review-totals .grand {
       padding-top: 8px;
       font-size: 1.1rem;
}

.checkout-error {
       margin: 14px 0 0;
       padding: 12px 14px;
       border-radius: 12px;
       background: color-mix(in srgb, var(--c-error) 12%, transparent);
       color: var(--c-error);
       font-weight: 600;
}

.checkout-footer {
       padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
       border-top: 1px solid var(--c-line);
}

.checkout-primary {
       width: 100%;
       height: 52px;
       border: 0;
       border-radius: 14px;
       background: var(--c-accent);
       color: #fff;
       font: inherit;
       font-weight: 700;
       cursor: pointer;
}

.checkout-primary:disabled {
       opacity: 0.6;
       cursor: progress;
}
</style>
