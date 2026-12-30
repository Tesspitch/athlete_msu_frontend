import { createApp } from 'vue'
import '@fontsource-variable/noto-sans-thai'
import '@fontsource/barlow-condensed/800.css'
import '../theme.css'
import './account.css'
import LoginPage from './LoginPage.vue'
import { mountWithRecovery } from '../utils/preloadRecovery.js'

mountWithRecovery(createApp, LoginPage)
