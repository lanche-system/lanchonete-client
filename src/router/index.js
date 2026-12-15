
import { createRouter, createWebHistory } from 'vue-router'

const routes = [
       {
              path: '/',
              name: 'home',
              component: () => import('../views/HomeView.vue')
       },
       {
              path: '/acompanhar/:token',
              name: 'order-tracking',
              component: () => import('../views/OrderTrackingView.vue')
       }
]

const router = createRouter({
       history: createWebHistory(),
       routes
})

export default router
