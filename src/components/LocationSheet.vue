<script setup>
import { ref, watch } from 'vue'
import { useDelivery } from '../composables/useDelivery'

const props = defineProps({ open: Boolean })
const emit = defineEmits(['update:open'])

const { delivery, status, message, detectLocation, setManualAddress, setPickup } =
       useDelivery()

const mode = ref('delivery')
const manual = ref('')

watch(
       () => props.open,
       isOpen => {
              if (!isOpen) return

              mode.value = delivery.value?.mode || 'delivery'
              manual.value =
                     delivery.value?.source === 'manual' && delivery.value?.mode === 'delivery'
                            ? delivery.value.address
                            : ''
       }
)

function close() {
       emit('update:open', false)
}

async function allowLocation() {
       if (await detectLocation()) close()
}

function saveManual() {
       if (!manual.value.trim()) return

       setManualAddress(manual.value)
       close()
}

function choosePickup() {
       setPickup()
       close()
}
</script>

<template>
       <div v-if="open" class="modal-overlay" @click.self="close">
              <section class="location-sheet" role="dialog" aria-label="Como deseja receber?">
                     <div class="sheet-header">
                            <h2>Como deseja receber?</h2>

                            <button class="icon-button" @click="close" aria-label="Fechar">
                                   <span class="material-symbols-rounded">close</span>
                            </button>
                     </div>

                     <div class="segmented" role="tablist">
                            <button :class="{ active: mode === 'delivery' }" @click="mode = 'delivery'">
                                   <span class="material-symbols-rounded">two_wheeler</span>
                                   Entrega
                            </button>

                            <button :class="{ active: mode === 'pickup' }" @click="mode = 'pickup'">
                                   <span class="material-symbols-rounded">storefront</span>
                                   Retirada
                            </button>
                     </div>

                     <!-- ENTREGA -->
                     <div v-if="mode === 'delivery'" class="sheet-body">
                            <div class="location-card">
                                   <span class="location-card-icon">
                                          <span class="material-symbols-rounded filled">my_location</span>
                                   </span>

                                   <div>
                                          <strong>Usar minha localização</strong>
                                          <p>
                                                 Preenchemos o endereço de entrega automaticamente.
                                                 Seu navegador vai pedir permissão antes.
                                          </p>
                                   </div>
                            </div>

                            <button class="confirm-product" :disabled="status === 'loading'" @click="allowLocation">
                                   {{ status === 'loading' ? 'Buscando sua localização…' : 'Permitir e usar localização'
                                   }}
                            </button>

                            <p v-if="message" class="sheet-alert" role="alert">{{ message }}</p>

                            <p v-if="delivery?.source === 'gps' && delivery?.address" class="sheet-current">
                                   <span class="material-symbols-rounded filled">check_circle</span>
                                   {{ delivery.address }}
                            </p>

                            <div class="sheet-divider"><span>ou digite o endereço</span></div>

                            <label class="address-field">
                                   <span class="material-symbols-rounded">edit_location_alt</span>

                                   <input v-model="manual" type="text" placeholder="Rua, número, bairro"
                                          autocomplete="street-address" @keydown.enter="saveManual" />
                            </label>

                            <button class="secondary-button" :disabled="!manual.trim()" @click="saveManual">
                                   Salvar endereço
                            </button>
                     </div>

                     <!-- RETIRADA -->
                     <div v-else class="sheet-body">
                            <div class="location-card">
                                   <span class="location-card-icon">
                                          <span class="material-symbols-rounded filled">storefront</span>
                                   </span>

                                   <div>
                                          <strong>Retire no balcão</strong>
                                          <p>Você faz o pedido pelo app e busca na loja quando estiver pronto.</p>
                                   </div>
                            </div>

                            <button class="confirm-product" @click="choosePickup">Retirar na loja</button>
                     </div>
              </section>
       </div>
</template>
