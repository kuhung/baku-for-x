import '@fontsource-variable/figtree'
import './styles/index.css'

import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'

import App from './App'

const rootEl = document.getElementById('root')!
const tree = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

if (rootEl.firstElementChild) {
  hydrateRoot(rootEl, tree)
} else {
  createRoot(rootEl).render(tree)
}
