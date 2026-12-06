import './assets/main.css'

import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from './App.vue'
import { i18n } from './locales'
import router from './router'
import { setUnauthorizedHandler } from './services/api'
import { useAuthStore } from './stores/authStore'
import { useSettingsStore } from './stores/settingsStore'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(i18n)
const auth = useAuthStore(pinia)
setUnauthorizedHandler(() => {
  const hadSession = auth.isAuthenticated
  auth.clearAuth()
  if (hadSession && router.currentRoute.value.name !== 'login') {
    void router.replace({ name: 'login' })
  }
})
app.use(router)

// Applies the saved language to vue-i18n and <html lang> before the first render.
useSettingsStore()

app.mount('#app')
