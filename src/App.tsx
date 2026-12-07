import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Website, FlipbookPage } from './pages';

// three.js is heavy, so the garden is only downloaded when someone opens it
const GardenPage = lazy(() => import('./pages/GardenPage'));

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Website />} />
        <Route path="/gallery" element={<FlipbookPage />} />
        <Route
          path="/garden"
          element={
            <Suspense fallback={<div style={{ minHeight: '100vh', background: '#03020a' }} />}>
              <GardenPage />
            </Suspense>
          }
        />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
