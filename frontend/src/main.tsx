import "@fontsource-variable/onest";
import "@fontsource-variable/literata";
import "./index.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { Shell } from "./components/Shell";
import { SelectionProvider } from "./lib/selection";
import { AnalysisPage } from "./pages/AnalysisPage";
import { ChangesPage } from "./pages/ChangesPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { CompanyPage } from "./pages/CompanyPage";
import { DirectivePage } from "./pages/DirectivePage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { LandingPage } from "./pages/LandingPage";
import { MarketPage } from "./pages/MarketPage";
import { RadarPage } from "./pages/RadarPage";
import { SellerPage } from "./pages/SellerPage";
import { ArchiveStatsPage, StatsPage } from "./pages/StatsPage";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: false } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <SelectionProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/radar" replace />} />
            <Route path="/arxiv" element={<LandingPage />} />
            <Route
              element={
                <Shell>
                  <Outlet />
                </Shell>
              }
            >
              <Route path="/radar" element={<RadarPage />} />
              <Route path="/radar/bozor/:code" element={<MarketPage />} />
              <Route path="/radar/sotuvchi/:id" element={<SellerPage />} />
              <Route path="/hujjatlar" element={<DocumentsPage />} />
              <Route path="/kolleksiyalar" element={<CollectionsPage />} />
              <Route path="/kolleksiyalar/:collectionId" element={<CollectionsPage />} />
              <Route path="/tahlil" element={<AnalysisPage />} />
              <Route path="/tahlil/:versionId" element={<AnalysisPage />} />
              <Route path="/ozgarishlar" element={<ChangesPage />} />
              <Route path="/ozgarishlar/:docId" element={<ChangesPage />} />
              <Route path="/korsatma" element={<DirectivePage />} />
              <Route path="/korsatma/:versionId" element={<DirectivePage />} />
              <Route path="/statistika" element={<StatsPage />} />
              <Route path="/arxiv/statistika" element={<ArchiveStatsPage />} />
              <Route path="/kompaniya/:name" element={<CompanyPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </SelectionProvider>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            fontFamily: "var(--font-sans)",
            borderRadius: "var(--radius-panel)",
            border: "1px solid var(--color-rule)",
            color: "var(--color-ink)",
          },
        }}
      />
    </QueryClientProvider>
  </StrictMode>,
);
