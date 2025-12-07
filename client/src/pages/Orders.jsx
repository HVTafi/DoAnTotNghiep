import { useEffect, useState } from 'react'
import api from '../utils/api'
import './Orders.css'

// Helper function to fetch address name from code
const fetchAddressName = async (type, code, districtCode = null) => {
  if (!code) return null;
  
  // Convert code to string and ensure it's numeric
  const codeStr = String(code).trim();
  if (!codeStr || codeStr === '0' || codeStr === '') return null;
  
  try {
    let url = '';
    if (type === 'province') {
      url = `https://provinces.open-api.vn/api/p/${codeStr}`;
    } else if (type === 'district') {
      url = `https://provinces.open-api.vn/api/d/${codeStr}`;
    } else if (type === 'ward') {
      // For ward, we can try direct API or fetch from district
      url = `https://provinces.open-api.vn/api/w/${codeStr}`;
    }
    
    if (!url) return null;
    
    const res = await fetch(url);
    if (!res.ok) {
      // If direct ward API fails, try fetching from district
      if (type === 'ward' && districtCode) {
        try {
          const districtRes = await fetch(`https://provinces.open-api.vn/api/d/${districtCode}?depth=2`);
          if (districtRes.ok) {
            const districtData = await districtRes.json();
            const ward = districtData.wards?.find(w => String(w.code) === codeStr);
            if (ward) return ward.name;
          }
        } catch (e) {
          console.error('Error fetching ward from district:', e);
        }
      }
      return null;
    }
    
    const data = await res.json();
    return data.name || null;
  } catch (err) {
    console.error(`Error fetching ${type} name for code ${codeStr}:`, err);
    
    // Fallback: try fetching ward from district if direct API fails
    if (type === 'ward' && districtCode) {
      try {
        const districtRes = await fetch(`https://provinces.open-api.vn/api/d/${districtCode}?depth=2`);
        if (districtRes.ok) {
          const districtData = await districtRes.json();
          const ward = districtData.wards?.find(w => String(w.code) === codeStr);
          if (ward) return ward.name;
        }
      } catch (e) {
        console.error('Error in fallback ward fetch:', e);
      }
    }
    
    return null;
  }
};

export default function UserOrders() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const pageSize = 10
  const [addressNames, setAddressNames] = useState({}) // Cache for address names

  const loadOrders = () => {
    setLoading(true)
    api.get('/orders/my', { params: { page, limit: pageSize } })
      .then(({ data }) => {
        setOrders(data.orders || [])
        setPages(data.pages || 1)
      })
      .catch(err => setError(err?.response?.data?.message || 'Không tải được đơn hàng'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadOrders() }, [page])

  // Load address names for orders that only have codes
  useEffect(() => {
    if (orders.length === 0) return;
    
    const loadMissingNames = async () => {
      const newNames = { ...addressNames };
      let hasNew = false;

      for (const order of orders) {
        if (!order.shipping) continue;
        const { province, district, ward, provinceName, districtName, wardName } = order.shipping;

        // Fetch province name if missing
        if (province && !provinceName && !newNames[`province_${province}`]) {
          const name = await fetchAddressName('province', province);
          if (name) {
            newNames[`province_${province}`] = name;
            hasNew = true;
          }
        }

        // Fetch district name if missing
        if (district && !districtName && !newNames[`district_${district}`]) {
          const name = await fetchAddressName('district', district);
          if (name) {
            newNames[`district_${district}`] = name;
            hasNew = true;
          }
        }

        // Fetch ward name if missing (need district code for fallback)
        if (ward && !wardName && !newNames[`ward_${ward}`]) {
          const name = await fetchAddressName('ward', ward, district);
          if (name) {
            newNames[`ward_${ward}`] = name;
            hasNew = true;
          }
        }
      }

      if (hasNew) {
        setAddressNames(newNames);
      }
    };

    loadMissingNames();
  }, [orders])

  const getStatusBadge = (status) => {
    const map = {
      'Chờ xác nhận': 'status-pending',
      'Đã xác nhận': 'status-processing',
      'Đang giao hàng': 'status-shipped',
      'Đã giao': 'status-delivered',
      'Đã hủy': 'status-cancelled'
    }
    return <span className={`status-badge ${map[status] || 'status-unknown'}`}>{status}</span>
  }

  const updateStatus = async (orderId, payload) => {
    try {
      await api.put(`/orders/${orderId}/status`, payload)
      loadOrders()
    } catch (err) {
      alert(err?.response?.data?.message || 'Cập nhật thất bại')
    }
  }

  const handleCancel = (order) => {
    const reason = prompt('Nhập lý do hủy đơn:')
    if (!reason) return
    const orderId = order.id || order._id
    updateStatus(orderId, { status: 'Đã hủy', cancelReason: reason })
  }

  const handleConfirmReceived = (order) => {
    const orderId = order.id || order._id
    updateStatus(orderId, { status: 'Đã giao' })
  }

  return (
    <div className="container">
      <h2>Đơn hàng của bạn</h2>
      {loading ? <p>Đang tải...</p> : error ? <p className="error">{error}</p> : (
        <div className="orders-list">
          {orders.map(o => (
            <div key={o.id || o._id} className="order-card">
              <div className="order-header">
                <div><b>Mã đơn:</b> {o.id || o._id}</div>
                <div><b>Ngày:</b> {new Date(o.createdAt).toLocaleString('vi-VN')}</div>
              </div>
              <div className="order-status" style={{ display:'flex', gap:12, flexWrap:'wrap', marginBottom: '10px' }}>
                <span><b>Thanh toán:</b> {o.paymentMethod} ({o.paymentStatus === 'PAID' ? 'Đã thanh toán' : o.paymentStatus === 'PENDING' ? 'Chờ thanh toán' : 'Thất bại'})</span>
                <span><b>Trạng thái:</b> {getStatusBadge(o.status)}</span>
                <span><b>Tổng tiền:</b> {o.totalAmount.toLocaleString('vi-VN')}₫</span>
              </div>
              {o.shipping && (() => {
                // Get address names - prefer stored name, then fetched name, fallback to code
                const provinceName = o.shipping.provinceName || addressNames[`province_${o.shipping.province}`] || null;
                const districtName = o.shipping.districtName || addressNames[`district_${o.shipping.district}`] || null;
                const wardName = o.shipping.wardName || addressNames[`ward_${o.shipping.ward}`] || null;
                
                return (
                  <div style={{ backgroundColor: '#f8f9fa', padding: '10px', marginBottom: '10px', borderRadius: '5px' }}>
                    <h4 style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#333' }}>Địa chỉ giao hàng</h4>
                    <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Người nhận:</strong> {o.shipping.name}</p>
                    <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Địa chỉ:</strong> {o.shipping.address}</p>
                    {provinceName && <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Tỉnh/TP:</strong> {provinceName}</p>}
                    {districtName && <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Quận/Huyện:</strong> {districtName}</p>}
                    {wardName && <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Phường/Xã:</strong> {wardName}</p>}
                    {/* Only show code as fallback if we couldn't fetch name */}
                    {!provinceName && o.shipping.province && <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Tỉnh/TP:</strong> {o.shipping.province}</p>}
                    {!districtName && o.shipping.district && <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Quận/Huyện:</strong> {o.shipping.district}</p>}
                    {!wardName && o.shipping.ward && <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Phường/Xã:</strong> {o.shipping.ward}</p>}
                    <p style={{ margin: '4px 0', fontSize: '13px' }}><strong>Số điện thoại:</strong> {o.shipping.phone}</p>
                  </div>
                );
              })()}
              <div className="order-items">
                {o.items.map((it, idx) => (
                  <div key={idx} className="order-item">
                    <div className="item-image"><img src={it.image} alt={it.name} /></div>
                    <div className="item-info">
                      <div className="name">{it.name}</div>
                      <div className="meta">Màu: {it.color || '-'} | Size: {it.size || '-'}</div>
                    </div>
                    <div className="item-qty">x{it.quantity}</div>
                    <div className="item-price">{(it.price*it.quantity).toLocaleString('vi-VN')}₫</div>
                  </div>
                ))}
              </div>
              <div className="order-actions" style={{ display:'flex', gap:8, flexWrap:'wrap', marginTop:8 }}>
                {o.status === 'Đã giao' && <span className="muted">Đơn hàng đã hoàn tất</span>}
                {o.status === 'Đã hủy' && <span className="muted">Đơn hàng đã bị hủy</span>}
                {o.status === 'Đang giao hàng' && <button className="btn-outline" onClick={()=>handleConfirmReceived(o)}>Xác nhận đã nhận hàng</button>}
                {o.status !== 'Đã giao' && o.status !== 'Đã hủy' && o.status !== 'Đang giao hàng' && (
                  <button className="btn-danger" onClick={()=>handleCancel(o)}>Hủy đơn</button>
                )}
              </div>
              {o.status === 'Đã hủy' && <div><b>Lý do hủy:</b> {o.cancelReason} ({o.cancelledBy})</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}