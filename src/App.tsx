import { Component, type ErrorInfo, type ReactNode } from 'react';
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
} from 'react-router-dom';
import { BrandLoader } from './components/BrandLoader';
import { PWAUpdateBanner } from './components/PWAUpdateBanner';
import { WelcomeModal } from './components/WelcomeModal';
import { StoreProvider, useStore } from './lib/StoreContext';
import { AdminPanelPage } from './pages/admin/AdminPanelPage';
import { WebmailPortalPage } from './pages/admin/WebmailPortalPage';
import {
  CheckoutFailedPage,
  CheckoutSuccessPage,
} from './pages/CheckoutResultPages';
import { ItemRequestViewPage } from './pages/ItemRequestViewPage';
import { PrivacyPage, RefundsPage, TermsPage } from './pages/LegalPages';
import { OrderReviewPage } from './pages/OrderReviewPage';
import { ProductPage } from './pages/ProductPage';
import { StorefrontPage } from './pages/StorefrontPage';
import { detectHostMode } from './shared/domains';

function StoreShellContent() {
  const { loading, activeSeasonalTheme, settings, seasonalEnabled } = useStore();
  return (
    <>
      <BrandLoader
        loading={loading}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
      />
      <WelcomeModal />
      <Outlet />
    </>
  );
}

function StoreShell() {
  return (
    <StoreProvider>
      <StoreShellContent />
    </StoreProvider>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Silv Wears UI Error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center p-6">
          <div className="max-w-md space-y-4 rounded-[32px] border border-[var(--line)] bg-[var(--surface)] p-7 text-center">
            <h1 className="font-display text-2xl font-extrabold">
              Something went wrong
            </h1>
            <p className="text-sm text-[var(--muted)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="sw-btn-primary"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const hostMode =
    typeof window !== 'undefined'
      ? detectHostMode(window.location.hostname)
      : 'store';

  return (
    <AppErrorBoundary>
      <BrowserRouter>
        {hostMode === 'admin' ? (
          <Routes>
            <Route path="/" element={<AdminPanelPage isDedicatedHost />} />
            <Route path="/admin" element={<AdminPanelPage isDedicatedHost />} />
            <Route
              path="/admin/:section"
              element={<AdminPanelPage isDedicatedHost />}
            />
            <Route
              path="/:section"
              element={<AdminPanelPage isDedicatedHost />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        ) : hostMode === 'webmail' ? (
          <Routes>
            <Route path="/" element={<WebmailPortalPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        ) : (
          <Routes>
            <Route element={<StoreShell />}>
              <Route path="/" element={<StorefrontPage />} />
              <Route path="/product/:id" element={<ProductPage />} />
              <Route path="/request/:id" element={<ItemRequestViewPage />} />
              <Route path="/review" element={<OrderReviewPage />} />
              <Route path="/checkout/success" element={<CheckoutSuccessPage />} />
              <Route path="/checkout/failed" element={<CheckoutFailedPage />} />
            </Route>
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/refunds" element={<RefundsPage />} />
            <Route path="/admin" element={<AdminPanelPage />} />
            <Route path="/admin/:section" element={<AdminPanelPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </BrowserRouter>
      <PWAUpdateBanner />
    </AppErrorBoundary>
  );
}
