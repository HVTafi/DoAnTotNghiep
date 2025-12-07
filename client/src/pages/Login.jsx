import { useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../state/AuthContext.jsx'
import './Login.css'
export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await login(email, password)
      // Route strictly by role
      const role = data?.user?.role
      navigate(role === 'admin' ? '/admin' : '/', { replace: true })
    } catch (err) {
      setError(err?.response?.data?.message || 'Đăng nhập thất bại')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
    <div className="login-wrapper">
  <div className="login-container">

    {/* LEFT SIDE */}
    <div className="login-left">
      <div className="left-logo">
        <img src="https://img.freepik.com/premium-vector/vector-modern-monogram-initial-letter-aaa-logo-design-template_1156881-243.jpg" alt="logo" />
      </div>

      <h2>Shop AAA</h2>
      <p>AAA – nơi hội tụ phong cách và chất lượng. Mỗi sản phẩm đều được chọn lọc kỹ lưỡng để mang đến trải nghiệm mua sắm đẳng cấp</p>
    </div>

    {/* RIGHT SIDE */}
    <div className="login-right">
      <h1 className="login-title">Chào bạn đã đến với shop AAA</h1>
      <p className="login-subtitle">Vui lòng đăng nhập để trải nghiệm và mua sắm các sản phẩm chất lượng</p>

      <form onSubmit={handleSubmit} className="login-form">
        <div className="login-field">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            placeholder="Email..."
            required
          />
        </div>

        <div className="login-field">
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            placeholder="Password..."
            required
          />
        </div>

        {error && <div className="login-error">{error}</div>}

        <button type="submit" className="login-btn" disabled={loading}>
          {loading ? 'Đang xử lý...' : 'Đăng nhập'}
        </button>

        <p className="login-alt">
         Bạn chưa có tài khoản?
          <Link to="/register"> Đăng kí</Link>
        </p>
      </form>
    </div>

  </div>
</div>
</div>
  )
}

