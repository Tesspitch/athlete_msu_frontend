import '@fontsource/barlow-condensed/800.css'
import '@fontsource-variable/noto-sans-thai'
import { createApp } from 'vue'
import '../theme.css'
import EventsPage from './EventsPage.vue'
import { mountWithRecovery } from '../utils/preloadRecovery.js'

mountWithRecovery(createApp, EventsPage)
