import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Login from './pages/Login.jsx'
import Register from './pages/Register.jsx'
import AdminPage from './pages/AdminPage.jsx'
import ProductDetail from './pages/ProductDetail.jsx'
import Cart from './pages/Cart.jsx'
import Checkout from './pages/Checkout.jsx'
import Orders from './pages/Orders.jsx'
import { useAuth } from './state/AuthContext.jsx'
import { CartProvider } from './state/CartContext.jsx'
import Header from './components/Header.jsx'
import Footer from './components/Footer.jsx'
import Home from './pages/Home.jsx'
import Products from './pages/Products.jsx'

function AppContent() {
  const { user } = useAuth()
  const location = useLocation()
  const isAdminPage = location.pathname === '/admin'
  
  return (
    <div>
      {!isAdminPage && <Header />}
      <Routes>
          <Route path="/" element={<div className="page-container"><Home /></div>} />
          <Route path="/products" element={<div className="page-container"><Products /></div>} />
          <Route path="/product/:id" element={<div className="page-container"><ProductDetail /></div>} />
          <Route path="/cart" element={<div className="page-container"><Cart /></div>} />
          <Route
            path="/checkout"
            element={user ? <div className="page-container"><Checkout /></div> : <Navigate to="/login" />}
          />
          <Route
            path="/login"
            element={
              user ? (
                <Navigate to={user.role === 'admin' ? '/admin' : '/'} />
              ) : (
                <Login />
              )
            }
          />
          <Route
            path="/register"
            element={
              user ? (
                <Navigate to={user.role === 'admin' ? '/admin' : '/'} />
              ) : (
                <Register />
              )
            }
          />
          <Route 
            path="/orders" 
            element={
              user ? (
                <div className="page-container"><Orders /></div>
              ) : (
                <Navigate to="/login" state={{ from: '/orders' }} />
              )
            } 
          />
          <Route
            path="/admin"
            element={
              user
                ? (user.role === 'admin' ? <AdminPage /> : <Navigate to="/" />)
                : <Navigate to="/login" />
            }
          />
          <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      {!isAdminPage && <Footer />}
    </div>
  )
}

export default function App() {
  return (
    <CartProvider>
      <AppContent />
    </CartProvider>
  )
}


