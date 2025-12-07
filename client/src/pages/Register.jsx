import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../state/AuthContext.jsx'
import './Register.css'

export default function Register() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const { register } = useAuth()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await register(name, email, password)
      const role = data?.user?.role
      navigate(role === 'admin' ? '/admin' : '/', { replace: true })
    } catch (err) {
      setError(err?.response?.data?.message || 'Đăng ký thất bại')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="register-wrapper">
      <div className="register-card">

        {/* RIGHT SIDE */}
        <div className="register-right">
          <h1 className="register-title">Tạo tài khoản mới</h1>
          <p className="register-subtitle">Đăng ký để trải nghiệm và mua sắm các sản phẩm chất lượng</p>

          <form onSubmit={handleSubmit}>
            <div className="register-field">
              <input
                className="register-input"
                placeholder="Họ tên..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="register-field">
              <input
                className="register-input"
                placeholder="Email..."
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="register-field">
              <input
                className="register-input"
                placeholder="Password..."
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>

            {error && <div className="register-error">{error}</div>}

            <button className="register-btn" type="submit" disabled={loading}>
              {loading ? "Đang xử lý..." : "Đăng ký"}
            </button>
          </form>

          <p className="register-bottom">
            Bạn đã có tài khoản?
            <Link to="/login" className="register-link">Đăng nhập</Link>
          </p>
        </div>

        {/* LEFT SIDE */}
        <div className="register-left">
          <img
            src="https://img.freepik.com/premium-vector/vector-modern-monogram-initial-letter-aaa-logo-design-template_1156881-243.jpg"
            className="register-logo"
          />

          <h1 className="register-left-title">Shop AAA</h1>

          <p className="register-left-desc">
            Gia nhập AAA để bước vào thế giới thời trang tinh tế, nơi mỗi sản phẩm đều mang chuẩn mực chất lượng và phong cách.
          </p>
        </div>

      </div>
    </div>
  )
}
