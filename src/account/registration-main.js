import { createApp } from 'vue'
import '@fontsource-variable/noto-sans-thai'
import '../theme.css'
import './account.css'
import RegistrationPage from './RegistrationPage.vue'
import { mountWithRecovery } from '../utils/preloadRecovery.js'

mountWithRecovery(createApp, RegistrationPage)
