import { createApp } from 'vue'
import '@fontsource-variable/noto-sans-thai'
import '@fontsource/barlow-condensed/latin-800.css'
import App from './App.vue'
import './theme.css'
import './styles.css'
import { mountWithRecovery } from './utils/preloadRecovery.js'

mountWithRecovery(createApp, App)
