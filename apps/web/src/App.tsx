import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Skeleton } from './components/ui';
import { BankrollDetail } from './pages/BankrollDetail';
import { Bankrolls } from './pages/Bankrolls';
import { NotFound } from './pages/NotFound';

const Analyzer = lazy(() => import('./pages/Analyzer').then((m) => ({ default: m.Analyzer })));
const Optimizer = lazy(() => import('./pages/Optimizer').then((m) => ({ default: m.Optimizer })));
const BalanceSheets = lazy(() =>
  import('./pages/BalanceSheets').then((m) => ({ default: m.BalanceSheets })),
);
const BalanceSheetDetail = lazy(() =>
  import('./pages/BalanceSheets').then((m) => ({ default: m.BalanceSheetDetail })),
);
const Configuration = lazy(() =>
  import('./pages/Configuration').then((m) => ({ default: m.Configuration })),
);
const Risings = lazy(() => import('./pages/Risings').then((m) => ({ default: m.Risings })));
const Calculators = lazy(() =>
  import('./pages/Calculators').then((m) => ({ default: m.Calculators })),
);
const SettingsPage = lazy(() =>
  import('./pages/Settings').then((m) => ({ default: m.SettingsPage })),
);

function Fallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export function App() {
  return (
    <Layout>
      <Suspense fallback={<Fallback />}>
        <Routes>
          <Route path="/" element={<Navigate to="/bankrolls" replace />} />
          <Route path="/bankrolls" element={<Bankrolls />} />
          <Route path="/bankroll/:id" element={<BankrollDetail />} />
          <Route path="/analyzer" element={<Analyzer />} />
          <Route path="/analyzer/:id" element={<Analyzer />} />
          <Route path="/optimizer" element={<Optimizer />} />
          <Route path="/balancesheets" element={<BalanceSheets />} />
          <Route path="/balancesheets/:id" element={<BalanceSheetDetail />} />
          <Route
            path="/configuration"
            element={<Navigate to="/configuration/bookmakers" replace />}
          />
          <Route path="/configuration/:kind" element={<Configuration />} />
          <Route path="/risings" element={<Risings />} />
          <Route path="/calculator" element={<Calculators />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
