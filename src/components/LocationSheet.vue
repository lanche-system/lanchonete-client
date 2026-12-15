<script setup>
import { computed, ref, watch } from 'vue'
import { useDelivery } from '../composables/useDelivery'

const props = defineProps({
       open: Boolean
})

const emit = defineEmits(['update:open'])

const {
       delivery,
       zones,
       zonesLoading,
       zonesError,
       status,
       message,
       loadDeliveryZones,
       detectLocation,
       setDeliveryAddress,
       setPickup
} = useDelivery()

const mode = ref('delivery')

const form = ref({
       street: '',
       number: '',
       complement: '',
       deliveryZoneId: '',
       zipCode: '',
       reference: '',
       lat: null,
       lng: null,
       source: 'manual'
})

const selectedZone = computed(() =>
       zones.value.find(zone => zone.id === form.value.deliveryZoneId) || null
)

const selectedFee = computed(() =>
       Number(selectedZone.value?.fee || 0)
)

function formatPrice(value) {
       return Number(value || 0).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
       })
}

function close() {
       emit('update:open', false)
}

function clearCoordinates() {
       form.value.lat = null
       form.value.lng = null
       form.value.source = 'manual'
}

function fillSavedAddress() {
       const saved = delivery.value

       form.value = {
              street: saved?.street || '',
              number: saved?.number || '',
              complement: saved?.complement || '',
              deliveryZoneId: saved?.deliveryZoneId || '',
              zipCode: saved?.zipCode || '',
              reference: saved?.reference || '',
              lat: saved?.lat ?? null,
              lng: saved?.lng ?? null,
              source: saved?.source === 'gps' ? 'gps' : 'manual'
       }

       mode.value = saved?.mode || 'delivery'
}

watch(
       () => props.open,
       async isOpen => {
              if (!isOpen) return

              fillSavedAddress()

              await loadDeliveryZones()

              if (
                     delivery.value?.deliveryZoneId &&
                     zones.value.some(
                            zone => zone.id === delivery.value.deliveryZoneId
                     )
              ) {
                     form.value.deliveryZoneId =
                            delivery.value.deliveryZoneId
              }
       }
)

function selectZone() {
       // A região selecionada define bairro, cidade e taxa.
}

async function allowLocation() {
       const success = await detectLocation()

       if (success) {
              form.value.street = delivery.value?.street || ''
              form.value.number = delivery.value?.number || ''
              form.value.zipCode = delivery.value?.zipCode || ''
              form.value.lat = delivery.value?.lat ?? null
              form.value.lng = delivery.value?.lng ?? null
              form.value.source = 'gps'
       }
}

function saveAddress() {
       if (!form.value.street.trim()) {
              alert('Informe a rua.')
              return
       }

       if (!form.value.number.trim()) {
              alert('Informe o número ou digite s/n.')
              return
       }

       if (!form.value.deliveryZoneId) {
              alert('Selecione uma região de entrega.')
              return
       }

       try {
              setDeliveryAddress({
                     ...form.value,
                     source: form.value.source
              })

              close()
       } catch (error) {
              alert(error.message || 'Não foi possível salvar o endereço.')
       }
}

function choosePickup() {
       setPickup()
       close()
}
</script>

<template>
       <div v-if="open" class="modal-overlay" @click.self="close">
              <section class="location-sheet" role="dialog" aria-modal="true" aria-label="Como deseja receber?">
                     <div class="sheet-header">
                            <h2>Como deseja receber?</h2>

                            <button class="icon-button" type="button" aria-label="Fechar" @click="close">
                                   <span class="material-symbols-rounded">close</span>
                            </button>
                     </div>

                     <div class="segmented" role="tablist">
                            <button type="button" :class="{ active: mode === 'delivery' }" @click="mode = 'delivery'">
                                   <span class="material-symbols-rounded">two_wheeler</span>
                                   Entrega
                            </button>

                            <button type="button" :class="{ active: mode === 'pickup' }" @click="mode = 'pickup'">
                                   <span class="material-symbols-rounded">storefront</span>
                                   Retirada
                            </button>
                     </div>

                     <!-- ENTREGA -->
                     <div v-if="mode === 'delivery'" class="sheet-body">
                            <div class="location-card">
                                   <span class="location-card-icon">
                                          <span class="material-symbols-rounded filled">
                                                 my_location
                                          </span>
                                   </span>

                                   <div>
                                          <strong>Usar minha localização</strong>
                                          <p>
                                                 Podemos preencher parte do endereço
                                                 usando a localização do seu dispositivo.
                                          </p>
                                   </div>
                            </div>

                            <button class="confirm-product" type="button" :disabled="status === 'loading'"
                                   @click="allowLocation">
                                   {{
                                          status === 'loading'
                                                 ? 'Buscando localização…'
                                                 : 'Usar minha localização'
                                   }}
                            </button>

                            <p v-if="message" class="sheet-alert" role="alert">
                                   {{ message }}
                            </p>

                            <p v-if="form.source === 'gps' && form.lat !== null && form.lng !== null"
                                   class="sheet-success">
                                   <span class="material-symbols-rounded">check_circle</span>
                                   Localização GPS obtida.
                            </p>

                            <div class="sheet-divider">
                                   <span>Dados do endereço</span>
                            </div>

                            <label class="address-field">
                                   <span class="material-symbols-rounded">edit_location_alt</span>

                                   <input v-model="form.street" type="text" placeholder="Rua ou avenida"
                                          autocomplete="address-line1" @input="clearCoordinates" />
                            </label>

                            <label class="address-field">
                                   <span class="material-symbols-rounded">pin</span>

                                   <input v-model="form.number" type="text" placeholder="Número ou s/n"
                                          @input="clearCoordinates" />
                            </label>

                            <label class="address-field">
                                   <span class="material-symbols-rounded">apartment</span>

                                   <input v-model="form.complement" type="text" placeholder="Complemento (opcional)" />
                            </label>

                            <label class="address-field">
                                   <span class="material-symbols-rounded">location_on</span>

                                   <select v-model="form.deliveryZoneId" :disabled="zonesLoading || !zones.length"
                                          @change="selectZone">
                                          <option value="" disabled>
                                                 {{
                                                        zonesLoading
                                                               ? 'Carregando regiões…'
                                                               : 'Selecione seu bairro/região'
                                                 }}
                                          </option>

                                          <option v-for="zone in zones" :key="zone.id" :value="zone.id">
                                                 {{ zone.name }} — {{ zone.neighborhood }},
                                                 {{ zone.city }} · {{ formatPrice(zone.fee) }}
                                          </option>
                                   </select>
                            </label>

                            <p v-if="zonesError" class="sheet-alert" role="alert">
                                   {{ zonesError }}
                            </p>

                            <p v-else-if="!zonesLoading && !zones.length" class="sheet-alert">
                                   Nenhuma região de entrega está disponível no momento.
                            </p>

                            <div v-if="selectedZone" class="location-card">
                                   <span class="location-card-icon">
                                          <span class="material-symbols-rounded filled">
                                                 local_shipping
                                          </span>
                                   </span>

                                   <div>
                                          <strong>{{ selectedZone.name }}</strong>
                                          <p>
                                                 {{ selectedZone.neighborhood }},
                                                 {{ selectedZone.city }}
                                          </p>
                                          <p>
                                                 Taxa de entrega:
                                                 <strong>{{ formatPrice(selectedFee) }}</strong>
                                          </p>
                                   </div>
                            </div>

                            <label class="address-field">
                                   <span class="material-symbols-rounded">markunread_mailbox</span>

                                   <input v-model="form.zipCode" type="text" placeholder="CEP (opcional)"
                                          inputmode="numeric" />
                            </label>

                            <label class="address-field">
                                   <span class="material-symbols-rounded">near_me</span>

                                   <input v-model="form.reference" type="text"
                                          placeholder="Ponto de referência (opcional)" />
                            </label>

                            <button class="secondary-button" type="button" :disabled="zonesLoading ||
                                   !form.street.trim() ||
                                   !form.number.trim() ||
                                   !form.deliveryZoneId
                                   " @click="saveAddress">
                                   Salvar endereço
                            </button>
                     </div>

                     <!-- RETIRADA -->
                     <div v-else class="sheet-body">
                            <div class="location-card">
                                   <span class="location-card-icon">
                                          <span class="material-symbols-rounded filled">
                                                 storefront
                                          </span>
                                   </span>

                                   <div>
                                          <strong>Retire no balcão</strong>
                                          <p>
                                                 Você faz o pedido pelo app e busca
                                                 na loja quando estiver pronto.
                                          </p>
                                   </div>
                            </div>

                            <button class="confirm-product" type="button" @click="choosePickup">
                                   Retirar na loja
                            </button>
                     </div>
              </section>
       </div>
</template>
