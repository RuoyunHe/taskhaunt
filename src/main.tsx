import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/baskervville/latin-400.css'
import '@fontsource/baskervville/latin-400-italic.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import { App } from './App'
import './styles.css'
import './night.css'
import './planning.css'

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
