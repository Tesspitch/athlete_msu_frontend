import { createApp } from 'vue'
import '@fontsource-variable/noto-sans-thai'
import AdminApp from './AdminApp.vue'
import '../theme.css'
import './admin.css'
import { mountWithRecovery } from '../utils/preloadRecovery.js'

mountWithRecovery(createApp, AdminApp)
