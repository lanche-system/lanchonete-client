<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth'
import api from '../services/api'

const props = defineProps({
       open: { type: Boolean, default: false },
       cart: { type: Array, default: () => [] },
       subtotal: { type: Number, default: 0 },
       deliveryFee: { type: Number, default: 0 },
       prefillAddress: { type: String, default: '' },
       dark: { type: Boolean, default: false }
})

const emit = defineEmits(['update:open', 'placed'])

const { user, isLoggedIn, register, login, logout, saveAddress } = useAuth()

/* Quem já tem conta pula a primeira etapa */
const stepIds = computed(() =>
       isLoggedIn.value
              ? ['address', 'payment', 'review']
              : ['account', 'address', 'payment', 'review']
)

const stepTitles = {
       account: 'Sua conta',
       address: 'Entrega',
       payment: 'Pagamento',
       review: 'Revisão'
}

const step = ref(0)
const current = computed(() => stepIds.value[step.value])
const sending = ref(false)
const error = ref('')

const auth = reactive({ mode: 'register', name: '', phone: '', password: '' })

const form = reactive({
       type: 'delivery', // delivery | pickup
       street: '',
       number: '',
       district: '',
       reference: '',
       payment: 'pix', // pix | card | cash
       changeFor: ''
})

const paymentOptions = [
       { id: 'pix', label: 'Pix', hint: 'Pague pelo app do seu banco', icon: 'pix' },
       { id: 'card', label: 'Cartão na entrega', hint: 'Débito ou crédito na maquininha', icon: 'credit_card' },
       { id: 'cash', label: 'Dinheiro', hint: 'Pague ao receber', icon: 'payments' }
]

/* Endereço salvo na conta tem prioridade; senão usa o da localização */
function applySavedAddress() {
       const saved = user.value?.address

       if (saved) {
              Object.assign(form, {
                     street: saved.street || '',
                     number: saved.number || '',
                     district: saved.district || '',
                     reference: saved.reference || ''
              })
       } else if (!form.street && props.prefillAddress) {
              form.street = props.prefillAddress
       }
}

watch(
       () => props.open,
       isOpen => {
              if (!isOpen) return

              step.value = 0
              error.value = ''
              auth.mode = 'register'

              applySavedAddress()
       }
)

const fee = computed(() => (form.type === 'delivery' ? props.deliveryFee : 0))
const total = computed(() => props.subtotal + fee.value)

function formatPrice(value) {
       return Number(value || 0).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
       })
}

function maskPhone(value) {
       const digits = String(value || '').replace(/\D/g, '').slice(0, 11)

       if (digits.length <= 2) return digits
       if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`

       return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

const onlyDigits = value => String(value || '').replace(/\D/g, '')

/* Validação por etapa: devolve a mensagem de erro ou '' */
function validate(id) {
       if (id === 'account') {
              if (auth.mode === 'register' && auth.name.trim().length < 2) {
                     return 'Informe seu nome.'
              }

              if (onlyDigits(auth.phone).length < 10) return 'Informe um WhatsApp com DDD.'

              if (auth.password.length < 6) {
                     return 'A senha precisa ter pelo menos 6 caracteres.'
              }
       }

       if (id === 'address' && form.type === 'delivery') {
              if (!form.street.trim()) return 'Informe a rua.'
              if (!form.number.trim()) return 'Informe o número (ou "s/n").'
              if (!form.district.trim()) return 'Informe o bairro.'
       }

       if (id === 'payment' && form.payment === 'cash' && form.changeFor) {
              if (Number(form.changeFor) < total.value) {
                     return `O troco precisa ser para um valor maior que ${formatPrice(total.value)}.`
              }
       }

       return ''
}

async function authenticate() {
       sending.value = true

       try {
              const credentials = {
                     phone: onlyDigits(auth.phone),
                     password: auth.password
              }

              if (auth.mode === 'register') {
                     await register({ ...credentials, name: auth.name.trim() })
              } else {
                     await login(credentials)
              }

              auth.password = ''
              applySavedAddress()

              /* A etapa "Sua conta" some da lista, então o 0 passa a ser a Entrega */
              step.value = 0
       } catch (err) {
              error.value =
                     err?.response?.data?.message ||
                     (auth.mode === 'register'
                            ? 'Não foi possível criar a conta. Tente de novo.'
                            : 'WhatsApp ou senha incorretos.')
       } finally {
              sending.value = false
       }
}

async function next() {
       error.value = validate(current.value)
       if (error.value) return

       if (current.value === 'account') {
              await authenticate()
              return
       }

       step.value++
}

function back() {
       error.value = ''

       if (step.value === 0) close()
       else step.value--
}

function close() {
       if (sending.value) return
       emit('update:open', false)
}

function switchAccount() {
       logout()
       auth.mode = 'login'
       auth.phone = ''
       step.value = 0
}

async function submit() {
       for (const [index, id] of stepIds.value.slice(0, -1).entries()) {
              const message = validate(id)

              if (message) {
                     step.value = index
                     error.value = message
                     return
              }
       }

       sending.value = true
       error.value = ''

       const address =
              form.type === 'delivery'
                     ? {
                            street: form.street.trim(),
                            number: form.number.trim(),
                            district: form.district.trim(),
                            reference: form.reference.trim()
                     }
                     : null

       /* O cliente é identificado pelo token, não vai no corpo do pedido */
       const payload = {
              type: form.type,
              address,
              payment: {
                     method: form.payment,
                     changeFor:
                            form.payment === 'cash' && form.changeFor
                                   ? Number(form.changeFor)
                                   : null
              },
              items: props.cart.map(item => ({
                     productId: item.productId,
                     variantId: item.variantId,
                     quantity: item.quantity,
                     notes: item.notes || null,
                     addons: item.addons.map(addon => ({
                            addonId: addon.addonId,
                            quantity: addon.quantity
                     }))
              }))
       }

       try {
              const { data } = await api.post('/orders', payload)
              const order = data.data || data

              /* Guarda o endereço na conta para o próximo pedido (não bloqueia) */
              if (address) saveAddress(address).catch(() => { })

              emit('placed', { id: order.id, customerName: user.value?.name })
       } catch (err) {
              console.error('Erro ao criar pedido:', err)

              if (err?.response?.status === 401) {
                     logout()
                     auth.mode = 'login'
                     step.value = 0
                     error.value = 'Sua sessão expirou. Entre na sua conta para continuar.'
              } else {
                     error.value =
                            err?.response?.data?.message ||
                            'Não foi possível enviar o pedido. Confira a conexão e tente de novo.'
              }
       } finally {
              sending.value = false
       }
}
</script>

<template>
       <div v-if="open" class="checkout-overlay" :class="{ dark }" @click.self="close">
              <section class="checkout-sheet" role="dialog" aria-modal="true" aria-label="Finalizar pedido">
                     <header class="checkout-header">
                            <button class="checkout-icon" type="button" :aria-label="step === 0 ? 'Fechar' : 'Voltar'"
                                   @click="back">
                                   <span class="material-symbols-rounded">
                                          {{ step === 0 ? 'close' : 'arrow_back' }}
                                   </span>
                            </button>

                            <div class="checkout-title">
                                   <strong>{{ stepTitles[current] }}</strong>
                                   <small>Etapa {{ step + 1 }} de {{ stepIds.length }}</small>
                            </div>

                            <span class="checkout-icon placeholder"></span>
                     </header>

                     <div class="checkout-progress" aria-hidden="true">
                            <span v-for="(id, index) in stepIds" :key="id" :class="{ done: index <= step }"></span>
                     </div>

                     <div class="checkout-body">
                            <!-- CONTA -->
                            <div v-if="current === 'account'" class="checkout-fields">
                                   <div class="segmented" role="radiogroup" aria-label="Criar conta ou entrar">
                                          <button type="button" role="radio" :aria-checked="auth.mode === 'register'"
                                                 :class="{ active: auth.mode === 'register' }"
                                                 @click="auth.mode = 'register'; error = ''">
                                                 Criar conta
                                          </button>

                                          <button type="button" role="radio" :aria-checked="auth.mode === 'login'"
                                                 :class="{ active: auth.mode === 'login' }"
                                                 @click="auth.mode = 'login'; error = ''">
                                                 Já tenho conta
                                          </button>
                                   </div>

                                   <p class="checkout-lead">
                                          {{
                                                 auth.mode === 'register'
                                                        ? 'Com a conta, seus dados e endereço ficam salvos para os próximos pedidos.'
                                                        : 'Entre para continuar com seus dados salvos.'
                                          }}
                                   </p>

                                   <label v-if="auth.mode === 'register'" class="field">
                                          <span>Nome</span>
                                          <input v-model="auth.name" type="text" autocomplete="name"
                                                 placeholder="Como podemos te chamar?" />
                                   </label>

                                   <label class="field">
                                          <span>WhatsApp</span>
                                          <input :value="auth.phone" type="tel" inputmode="tel" autocomplete="tel"
                                                 placeholder="(85) 90000-0000"
                                                 @input="auth.phone = maskPhone($event.target.value)" />
                                   </label>

                                   <label class="field">
                                          <span>Senha</span>
                                          <input v-model="auth.password" type="password"
                                                 :autocomplete="auth.mode === 'register' ? 'new-password' : 'current-password'"
                                                 :placeholder="auth.mode === 'register' ? 'Mínimo de 6 caracteres' : 'Sua senha'"
                                                 @keydown.enter="next" />
                                   </label>
                            </div>

                            <!-- ENTREGA -->
                            <div v-else-if="current === 'address'" class="checkout-fields">
                                   <p class="checkout-lead">
                                          Pedido de <strong>{{ user?.name }}</strong>.
                                          <button type="button" class="link-button" @click="switchAccount">
                                                 Não é você?
                                          </button>
                                   </p>

                                   <div class="segmented" role="radiogroup" aria-label="Forma de recebimento">
                                          <button type="button" role="radio" :aria-checked="form.type === 'delivery'"
                                                 :class="{ active: form.type === 'delivery' }"
                                                 @click="form.type = 'delivery'">
                                                 <span class="material-symbols-rounded">two_wheeler</span>
                                                 Entrega
                                          </button>

                                          <button type="button" role="radio" :aria-checked="form.type === 'pickup'"
                                                 :class="{ active: form.type === 'pickup' }"
                                                 @click="form.type = 'pickup'">
                                                 <span class="material-symbols-rounded">storefront</span>
                                                 Retirar na loja
                                          </button>
                                   </div>

                                   <template v-if="form.type === 'delivery'">
                                          <label class="field">
                                                 <span>Rua</span>
                                                 <input v-model="form.street" type="text"
                                                        autocomplete="address-line1" />
                                          </label>

                                          <div class="field-row">
                                                 <label class="field small">
                                                        <span>Número</span>
                                                        <input v-model="form.number" type="text" inputmode="numeric" />
                                                 </label>

                                                 <label class="field">
                                                        <span>Bairro</span>
                                                        <input v-model="form.district" type="text" />
                                                 </label>
                                          </div>

                                          <label class="field">
                                                 <span>Ponto de referência (opcional)</span>
                                                 <input v-model="form.reference" type="text"
                                                        placeholder="Ex.: portão azul, ao lado da padaria" />
                                          </label>
                                   </template>

                                   <p v-else class="checkout-lead">
                                          Você retira o pedido no balcão. Avisamos no WhatsApp quando estiver pronto.
                                   </p>
                            </div>

                            <!-- PAGAMENTO -->
                            <div v-else-if="current === 'payment'" class="checkout-fields">
                                   <p class="checkout-lead">O pagamento é feito na {{ form.type === 'delivery' ?
                                          'entrega' : 'retirada' }}, exceto
                                          Pix.</p>

                                   <label v-for="option in paymentOptions" :key="option.id" class="pay-option"
                                          :class="{ selected: form.payment === option.id }">
                                          <span class="material-symbols-rounded">{{ option.icon }}</span>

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
                                          <li v-for="item in cart" :key="item.id">
                                                 <span>
                                                        {{ item.quantity }}x {{ item.name }}
                                                        <small v-if="item.variantName">{{ item.variantName }}</small>
                                                        <small v-for="addon in item.addons" :key="addon.addonId">
                                                               {{ addon.quantity }}x {{ addon.name }}
                                                        </small>
                                                        <small v-if="item.notes">Obs.: {{ item.notes }}</small>
                                                 </span>

                                                 <strong>{{ formatPrice(item.total) }}</strong>
                                          </li>
                                   </ul>

                                   <dl class="review-info">
                                          <div>
                                                 <dt>Cliente</dt>
                                                 <dd>{{ user?.name }} · {{ maskPhone(user?.phone) }}</dd>
                                          </div>

                                          <div>
                                                 <dt>{{ form.type === 'delivery' ? 'Entregar em' : 'Retirada' }}</dt>
                                                 <dd v-if="form.type === 'delivery'">
                                                        {{ form.street }}, {{ form.number }} · {{ form.district }}
                                                 </dd>
                                                 <dd v-else>Na loja</dd>
                                          </div>

                                          <div>
                                                 <dt>Pagamento</dt>
                                                 <dd>
                                                        {{paymentOptions.find(o => o.id === form.payment)?.label}}
                                                        <template v-if="form.payment === 'cash' && form.changeFor">
                                                               · troco para {{ formatPrice(form.changeFor) }}
                                                        </template>
                                                 </dd>
                                          </div>
                                   </dl>

                                   <div class="review-totals">
                                          <div><span>Subtotal</span><span>{{ formatPrice(subtotal) }}</span></div>
                                          <div>
                                                 <span>Entrega</span>
                                                 <span>{{ fee ? formatPrice(fee) : 'Grátis' }}</span>
                                          </div>
                                          <div class="grand"><strong>Total</strong><strong>{{ formatPrice(total)
                                                        }}</strong></div>
                                   </div>
                            </div>

                            <p v-if="error" class="checkout-error" role="alert">{{ error }}</p>
                     </div>

                     <footer class="checkout-footer">
                            <button v-if="current !== 'review'" class="checkout-primary" type="button"
                                   :disabled="sending" @click="next">
                                   <template v-if="current === 'account'">
                                          {{
                                                 sending
                                                        ? 'Aguarde…'
                                                        : auth.mode === 'register'
                                                               ? 'Criar conta e continuar'
                                                               : 'Entrar e continuar'
                                          }}
                                   </template>
                                   <template v-else>Continuar</template>
                            </button>

                            <button v-else class="checkout-primary" type="button" :disabled="sending" @click="submit">
                                   {{ sending ? 'Enviando pedido…' : `Enviar pedido · ${formatPrice(total)}` }}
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

.field {
       display: grid;
       gap: 6px;
       flex: 1;
}

.field.small {
       flex: 0 0 96px;
}

.field>span {
       font-size: 0.85rem;
       font-weight: 600;
}

.field input {
       height: 48px;
       padding: 0 14px;
       border: 1px solid transparent;
       border-radius: 12px;
       background: var(--c-field);
       color: inherit;
       font: inherit;
}

.field input:focus-visible {
       outline: 2px solid var(--c-accent);
       outline-offset: 1px;
}

.field-row {
       display: flex;
       gap: 10px;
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

.link-button {
       padding: 0;
       border: 0;
       background: none;
       color: var(--c-accent);
       font: inherit;
       font-weight: 600;
       cursor: pointer;
}
</style>
