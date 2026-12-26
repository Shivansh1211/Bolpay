import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import VendorPage from './pages/VendorPage'
import VendorDashboard from './pages/VendorDashboard'
import OrderStatusPage from './pages/OrderStatusPage'
import VendorQRPage from './pages/VendorQRPage'
import FraudLabPage from './pages/FraudLabPage'
import { LanguageProvider } from './i18n'

function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <Router>
          <Routes>
            <Route path="/" element={<LoginPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/v/:slug" element={<VendorPage />} />
            <Route path="/o/:orderCode" element={<OrderStatusPage />} />
            <Route path="/vendor/dashboard" element={<VendorDashboard />} />
            <Route path="/vendor/qr" element={<VendorQRPage />} />
            <Route path="/vendor/fraud-lab" element={<FraudLabPage />} />
          </Routes>
        </Router>
      </AuthProvider>
    </LanguageProvider>
  )
}

export default App
