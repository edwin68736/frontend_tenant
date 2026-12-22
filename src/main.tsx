import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { AppToaster } from '@/components/AppToaster'
import { AppErrorBoundary } from '@/components/AppErrorBoundary'
import { AuthProvider } from './contexts/AuthContext'
import { BranchProvider } from './contexts/BranchContext'
import { BranchCheckoutSeriesProvider } from './contexts/BranchCheckoutSeriesContext'
import { FeatureProvider } from './contexts/FeatureContext'
import { ModulesProvider } from './contexts/ModulesContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { UpdateNoticeHost } from '@/lib/updates/UpdateNotice'
import { NativeShellProvider } from '@/providers/NativeShellProvider'
import { TenantBindingProvider } from '@/contexts/TenantBindingContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
    <NativeShellProvider>
      <TenantBindingProvider>
      <AuthProvider>
        <FeatureProvider>
          <ModulesProvider>
          <BranchProvider>
            <BranchCheckoutSeriesProvider>
              <ThemeProvider>
                <App />
                <AppToaster />
                <UpdateNoticeHost />
              </ThemeProvider>
            </BranchCheckoutSeriesProvider>
          </BranchProvider>
          </ModulesProvider>
        </FeatureProvider>
      </AuthProvider>
      </TenantBindingProvider>
    </NativeShellProvider>
    </AppErrorBoundary>
  </React.StrictMode>,
)
