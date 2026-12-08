import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import { shouldRetry } from './api/queryRetry'
import { IS_DEMO, installDemoFetch } from './demo/demo'
import { LanguageProvider } from './i18n/LanguageProvider'
import { ToastProvider } from './ui/Toast'
import './index.css'

if (IS_DEMO) installDemoFetch()

// En GitHub Pages la app vive bajo /<repo>/; en local, en la raíz.
const basename = import.meta.env.BASE_URL.replace(/\/$/, '')

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <ToastProvider>
          <BrowserRouter basename={basename}>
            <App />
          </BrowserRouter>
        </ToastProvider>
      </LanguageProvider>
    </QueryClientProvider>
  </StrictMode>,
)
