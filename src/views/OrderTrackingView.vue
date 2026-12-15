<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import OrderTracking from '../components/OrderTracking.vue'

const route = useRoute()
const router = useRouter()

const trackingToken = computed(() => String(route.params.token || ''))

function closeTracking() {
       router.push('/')
}
</script>

<template>
       <OrderTracking :order-id="''" :tracking-token="trackingToken" :dark="false" store-whatsapp="5585988462790"
              @close="closeTracking" />
</template>
