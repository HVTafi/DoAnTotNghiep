import { useEffect, useState } from 'react';
import api from '../utils/api';
import './AdminPage.css';
import { useAuth } from '../state/AuthContext.jsx';
import { 
  BarChartOutlined, DownloadOutlined, ReloadOutlined, LogoutOutlined,
  ShoppingCartOutlined, CheckCircleOutlined, TruckOutlined, CloseCircleOutlined,
  UserOutlined, ShopOutlined, FileTextOutlined, GiftOutlined, StarOutlined,
  InboxOutlined, DollarCircleOutlined, ClockCircleOutlined
} from '@ant-design/icons';
import { Card, Row, Col, Statistic, Button, message } from 'antd';
import { Bar } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend } from 'chart.js';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

// Helper function to fetch address name from code
const fetchAddressName = async (type, code, districtCode = null) => {
  if (!code) return null;
  
  // Convert code to string and ensure it's valid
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

export default function AdminPage() {
  const { logout, user } = useAuth();
  
  const empty = { id: null, name: '', price: '', salePrice: '', image: '', category: '', stock: 0, isActive: true, description: '', colors: '', sizes: '' };

  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [expanded, setExpanded] = useState(false);
  const [ordersExpanded, setOrdersExpanded] = useState(false);
  const [bestSellersExpanded, setBestSellersExpanded] = useState(false);
  const pageSize = 100;

  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [bestSellers, setBestSellers] = useState([]);
  const [bestSellersLoading, setBestSellersLoading] = useState(false);
  const [bestSellersPeriod, setBestSellersPeriod] = useState('all');
  
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userForm, setUserForm] = useState({ id: null, name: '', email: '', role: 'user', password: '' });
  const [userFormVisible, setUserFormVisible] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [addressNames, setAddressNames] = useState({}); // Cache for address names
  
  if (!user || user.role !== 'admin') {
    return (
      <div style={{ 
        padding: 40, 
        textAlign: 'center', 
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: 16
      }}>
        <h2>Bạn không có quyền truy cập trang này.</h2>
        <p>Vui lòng đăng nhập với tài khoản admin.</p>
      </div>
    );
  }

  const loadProducts = () => {
    setLoading(true);
    api.get('/products', { params: { page: 1, limit: pageSize } })
      .then(({ data }) => {
        const updatedItems = (data.products || data.items || []).map(p => ({
          ...p,
          stockStatus: Number(p.stock) === 0 ? 'Hết hàng' : 'Còn hàng'
        }));
        setItems(updatedItems);
      })
      .catch(err => message.error(err?.response?.data?.message || 'Không tải được sản phẩm'))
      .finally(() => setLoading(false));
  };

  const loadOrders = () => {
    setOrdersLoading(true);
    api.get('/orders', { params: { page: 1, limit: pageSize } })
      .then(({ data }) => setOrders(data.orders || []))
      .catch(err => message.error(err?.response?.data?.message || 'Không tải được đơn hàng'))
      .finally(() => setOrdersLoading(false));
  };

  const fetchStats = async () => {
    try {
      setStatsLoading(true);
      const res = await api.get('/orders/stats');
      // Handle both wrapped and unwrapped responses
      setStats(res.data.success !== undefined ? res.data : res.data);
    } catch(err){
      message.error('Không tải được thống kê');
      setStats(null);
    } finally { setStatsLoading(false); }
  };

  const fetchBestSellers = async (period = 'all') => {
    try {
      setBestSellersLoading(true);
      const res = await api.get('/orders/best-sellers', { 
        params: { period, limit: 10 } 
      });
      setBestSellers(res.data.data || []);
    } catch(err){
      message.error('Không tải được danh sách sản phẩm bán chạy');
    } finally { setBestSellersLoading(false); }
  };

  // Load users
  const loadUsers = () => {
    setUsersLoading(true);
    api.get('/users', { 
      params: { 
        page: 1, 
        limit: pageSize,
        search: userSearch,
        role: userRoleFilter
      } 
    })
      .then(({ data }) => setUsers(data.users || []))
      .catch(err => message.error(err?.response?.data?.message || 'Không tải được danh sách người dùng'))
      .finally(() => setUsersLoading(false));
  };


  useEffect(() => {
    if (activeMenu === 'products') {
      loadProducts();
    } else if (activeMenu === 'orders') {
      loadOrders();
    } else if (activeMenu === 'dashboard') {
      fetchStats();
      fetchBestSellers(bestSellersPeriod);
    } else if (activeMenu === 'users') {
      loadUsers();
    }
  }, [activeMenu, bestSellersPeriod, userSearch, userRoleFilter]);

  useEffect(() => {
    if (orders.length === 0 || activeMenu !== 'orders') return;
    
    const loadMissingNames = async () => {
      const newNames = { ...addressNames };
      let hasNew = false;

      for (const order of orders) {
        if (!order.shipping) continue;
        const { province, district, ward, provinceName, districtName, wardName } = order.shipping;

       
        if (province && !provinceName && !newNames[`province_${province}`]) {
          const name = await fetchAddressName('province', province);
          if (name) {
            newNames[`province_${province}`] = name;
            hasNew = true;
          }
        }

        
        if (district && !districtName && !newNames[`district_${district}`]) {
          const name = await fetchAddressName('district', district);
          if (name) {
            newNames[`district_${district}`] = name;
            hasNew = true;
          }
        }

       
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
  
  }, [orders, activeMenu]);

  const handleRefresh = () => {
    if (activeMenu === 'products') loadProducts();
    else if (activeMenu === 'orders') loadOrders();
    else if (activeMenu === 'dashboard') {
      fetchStats();
      fetchBestSellers(bestSellersPeriod);
    } else if (activeMenu === 'users') {
      loadUsers();
    }
    message.success('Đã làm mới dữ liệu');
  };

  
  const handleEditUser = (u) => {
    setUserForm({ id: u.id || u._id, name: u.name, email: u.email, role: u.role, password: '' });
    setUserFormVisible(true);
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Bạn có chắc muốn xóa người dùng này?')) return;
    try {
      await api.delete(`/users/${userId}`);
      message.success('Xóa người dùng thành công');
      loadUsers();
    } catch(err) {
      message.error(err?.response?.data?.message || 'Xóa thất bại');
    }
  };

  const handleSaveUser = async () => {
    if (!userForm.name || !userForm.email) {
      message.error('Vui lòng nhập đầy đủ thông tin');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        name: userForm.name,
        email: userForm.email,
        role: userForm.role
      };
      if (userForm.password && userForm.password.length >= 6) {
        payload.password = userForm.password;
      }
      if (userForm.id) {
        await api.put(`/users/${userForm.id}`, payload);
        message.success('Cập nhật người dùng thành công');
      }
      setUserFormVisible(false);
      setUserForm({ id: null, name: '', email: '', role: 'user', password: '' });
      loadUsers();
    } catch(err) {
      message.error(err?.response?.data?.message || 'Lưu thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    if (window.confirm('Bạn có chắc muốn đăng xuất?')) {
      logout();
    }
  };

  const getCategories = () => {
    const categories = [...new Set(items.map(item => item.category).filter(Boolean))];
    return categories.sort();
  };

  const getFilteredProducts = () => {
    if (selectedCategory === 'all') return items;
    return items.filter(item => item.category === selectedCategory);
  };

  const getDisplayedProducts = () => {
    const filtered = getFilteredProducts();
    if (expanded) return filtered;
    return filtered.slice(0, 8);
  };

  const getDisplayedOrders = () => {
    if (ordersExpanded) return orders;
    return orders.slice(0, 5);
  };

  const getDisplayedBestSellers = () => {
    if (bestSellersExpanded) return bestSellers;
    return bestSellers.slice(0, 4);
  };

  const onEdit = (p) => {
    setForm({
      id: p.id || p._id,
      name: p.name || '',
      price: p.price ?? '',
      salePrice: p.salePrice ?? '',
      image: (p.images && p.images[0]) || '',
      category: p.category === 'general' ? '' : (p.category || ''),
      stock: p.stock ?? 0,
      isActive: p.isActive ?? true,
      description: p.description || '',
      colors: Array.isArray(p.colors) ? p.colors.join(', ') : '',
      sizes: Array.isArray(p.sizes) ? p.sizes.join(', ') : ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onDelete = async (id) => {
    if(!confirm('Xóa sản phẩm này?')) return;
    try { 
      await api.delete(`/products/${id}`); 
      message.success('Xóa sản phẩm thành công');
      loadProducts(); 
    } 
    catch(err){ 
      message.error(err?.response?.data?.message || 'Xóa thất bại'); 
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        price: Number(form.price),
        salePrice: form.salePrice!=='' ? Number(form.salePrice):undefined,
        images: form.image?[form.image]:[],
        category: form.category,
        stock: Number(form.stock||0),
        isActive: !!form.isActive,
        description: form.description,
        colors: form.colors.split(',').map(s=>s.trim()).filter(Boolean),
        sizes: form.sizes.split(',').map(s=>s.trim()).filter(Boolean),
      };
      if(form.id) {
        await api.put(`/products/${form.id}`, payload);
        message.success('Cập nhật sản phẩm thành công');
      } else {
        await api.post('/products', payload);
        message.success('Thêm sản phẩm thành công');
      }
      setForm(empty); 
      loadProducts();
    } catch(err){ 
      message.error(err?.response?.data?.message || 'Lưu thất bại'); 
    }
    finally{ setSaving(false); }
  };

  const updateOrderStatus = async (id, next) => {
    try {
      const res = await api.put(`/orders/${id}/status`, next);
      const updatedOrder = res.data.order;
      setOrders(prev => prev.map(o => (o.id===id||o._id===id)?updatedOrder:o));
      message.success('Cập nhật trạng thái đơn hàng thành công');
    } catch(err){ 
      message.error(err?.response?.data?.message || 'Cập nhật thất bại'); 
    }
  };

  const handleCancel = (order) => {
    const reason = window.prompt("Nhập lý do hủy đơn:");
    if (!reason || reason.trim() === "") { 
      message.error("Lý do hủy là bắt buộc!"); 
      return; 
    }
    const orderId = order.id || order._id;
    updateOrderStatus(orderId, { status: "Đã hủy", cancelReason: reason, cancelledBy: "Admin" });
  };

  const getStatusBadge = (status) => {
    const map = {
      'Chờ xác nhận':'status-pending',
      'Đã xác nhận':'status-processing',
      'Đang giao hàng':'status-shipped',
      'Đã giao':'status-delivered',
      'Đã hủy':'status-cancelled'
    };
    return <span className={`status-badge ${map[status]||'status-unknown'}`}>{status}</span>;
  };

  const getMonthlyChartData = () => {
    if (!stats?.monthlyRevenueStats) return { labels: [], datasets: [] };
    const months = ['Tháng 1','Tháng 2','Tháng 3','Tháng 4','Tháng 5','Tháng 6','Tháng 7','Tháng 8','Tháng 9','Tháng 10','Tháng 11','Tháng 12'];
    const monthlyData = Array(12).fill(0);
    stats.monthlyRevenueStats.forEach(item => { monthlyData[item._id - 1] = item.total; });
    return { labels: months, datasets:[{ label:'Doanh thu (VNĐ)', data:monthlyData, backgroundColor:'rgba(54,162,235,0.5)', borderColor:'rgba(54,162,235,1)', borderWidth:1 }]};
  };

  const chartOptions = {
    responsive: true,
    plugins: {
      legend: { position: 'top' },
      title: { display: true, text: `Thống kê doanh thu`, font: { size: 16 } },
      tooltip: { callbacks: { label: ctx => ` ${ctx.parsed.y.toLocaleString()} VNĐ` } }
    },
    scales: { y: { beginAtZero: true, ticks: { callback: value => value.toLocaleString() } } }
  };

  const handleExportExcel = () => {
    if(!stats) return;
    try {
      const data = [
        ['Chỉ số','Giá trị'],
        ['Tổng số đơn hàng', stats.overview.totalOrders],
        ['Đơn đã giao', stats.overview.deliveredOrders],
        ['Đơn đang giao', stats.overview.deliveringOrders],
        ['Đơn đã hủy', stats.overview.cancelledOrders],
        ['Doanh thu tháng (VNĐ)', stats.monthlyRevenueStats.reduce((a,b)=>a.total+b,0)],
      ];
      const ws = XLSX.utils.aoa_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Thống kê đơn hàng');
      const buf = XLSX.write(wb, { bookType:'xlsx', type:'array' });
      saveAs(new Blob([buf], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' }),
        `thong-ke-don-hang-${new Date().toISOString().split('T')[0]}.xlsx`);
      message.success('Xuất file Excel thành công!');
    } catch(err){ console.error(err); message.error('Xuất thất bại'); }
  };

  
  const calculateRevenue = () => {
    if (!stats) return { total: 0, today: 0, week: 0, month: 0 };
    const total = stats.monthlyRevenueStats?.reduce((sum, item) => sum + (item.total || 0), 0) || 0;
    const today = stats.revenue?.daily || 0;
    const week = stats.revenue?.weekly || 0;
    const month = stats.revenue?.monthly || 0;
    return { total, today, week, month };
  };

  const revenue = calculateRevenue();

  
  const getOrderCountsByTime = () => {
    if (!stats) return { today: 0, week: 0, month: 0 };
    return { 
      today: stats.orderCounts?.daily || 0, 
      week: stats.orderCounts?.weekly || 0, 
      month: stats.orderCounts?.monthly || 0 
    };
  };

  const orderCounts = getOrderCountsByTime();

  const menuItems = [
    { key: 'dashboard', label: 'Dashboard', icon: <BarChartOutlined /> },
    { key: 'products', label: 'Quản lý Sản phẩm', icon: <ShopOutlined /> },
    { key: 'orders', label: 'Quản lý Đơn hàng', icon: <InboxOutlined /> },
    { key: 'users', label: 'Quản lý Người dùng', icon: <UserOutlined /> },
  ];

  return (
    <div className="admin-layout">
      {/* Sidebar */}
      <aside className="admin-sidebar">
        <div className="sidebar-header">
          <h2>Admin Panel</h2>
        </div>
        <nav className="sidebar-nav">
          {menuItems.map(item => (
            <button
              key={item.key}
              className={`nav-item ${activeMenu === item.key ? 'active' : ''}`}
              onClick={() => setActiveMenu(item.key)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>

     
      <main className="admin-main">
        
        <header className="admin-header">
          <h1 className="page-title">
            {activeMenu === 'dashboard' && <><BarChartOutlined /> Quản lý Thu nhập</>}
            {activeMenu === 'products' && <><ShopOutlined /> Quản lý Sản phẩm</>}
            {activeMenu === 'orders' && <><InboxOutlined /> Quản lý Đơn hàng</>}
            {activeMenu === 'users' && <><UserOutlined /> Quản lý Người dùng</>}
          </h1>
          <div className="header-actions">
            <Button 
              type="default" 
              icon={<ReloadOutlined />} 
              onClick={handleRefresh}
              size="large"
            >
              Làm mới
            </Button>
            <Button 
              type="primary" 
              danger
              icon={<LogoutOutlined />} 
              onClick={handleLogout}
              size="large"
            >
              Đăng xuất
            </Button>
          </div>
        </header>

        {/* Content Area */}
        <div className="admin-content">
          {activeMenu === 'dashboard' && (
            <div className="dashboard-content">
              {/* Tổng quan Section */}
              <section className="overview-section">
                <h2 className="section-title">Tổng quan</h2>
                <div className="overview-cards">
                  <div className="overview-card card-orders">
                    <div className="card-icon">
                      <InboxOutlined style={{ fontSize: 32, color: '#8B4513' }} />
                    </div>
                    <div className="card-content">
                      <div className="card-value">{stats?.overview?.totalOrders || 0}</div>
                      <div className="card-label">TỔNG ĐƠN HÀNG</div>
                    </div>
                  </div>

                  <div className="overview-card card-revenue">
                    <div className="card-icon">
                      <DollarCircleOutlined style={{ fontSize: 32, color: '#FFD700' }} />
                    </div>
                    <div className="card-content">
                      <div className="card-value">{(revenue?.total || 0).toLocaleString('vi-VN')} đ</div>
                      <div className="card-label">TỔNG THU NHẬP</div>
                    </div>
                  </div>

                  <div className="overview-card card-delivered">
                    <div className="card-icon">
                      <CheckCircleOutlined style={{ fontSize: 32, color: '#52c41a' }} />
                    </div>
                    <div className="card-content">
                      <div className="card-value">{stats?.overview?.deliveredOrders || 0}</div>
                      <div className="card-label">ĐÃ GIAO THÀNH CÔNG</div>
                    </div>
                  </div>

                  <div className="overview-card card-pending">
                    <div className="card-icon">
                      <ClockCircleOutlined style={{ fontSize: 32, color: '#1677ff' }} />
                    </div>
                    <div className="card-content">
                      <div className="card-value">{stats?.overview?.deliveringOrders || 0}</div>
                      <div className="card-label">ĐANG ĐỢI GIAO</div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Thống kê theo thời gian */}
              <section className="time-stats-section">
                <h2 className="section-title">Thống kê theo thời gian</h2>
                <div className="time-stats-cards">
                  <div className="time-stat-card stat-today">
                    <div className="time-stat-header">
                      <BarChartOutlined style={{ fontSize: 20 }} />
                      <span>Hôm nay</span>
                    </div>
                    <div className="time-stat-content">
                      <div className="time-stat-item">
                        <span>Số lượng đơn:</span>
                        <strong>{orderCounts?.today || 0}</strong>
                      </div>
                      <div className="time-stat-item">
                        <span>Thu nhập:</span>
                        <strong>{(revenue?.today || 0).toLocaleString('vi-VN')} đ</strong>
                      </div>
                    </div>
                  </div>

                  <div className="time-stat-card stat-week">
                    <div className="time-stat-header">
                      <BarChartOutlined style={{ fontSize: 20 }} />
                      <span>Tuần này</span>
                    </div>
                    <div className="time-stat-content">
                      <div className="time-stat-item">
                        <span>Số lượng đơn:</span>
                        <strong>{orderCounts?.week || 0}</strong>
                      </div>
                      <div className="time-stat-item">
                        <span>Thu nhập:</span>
                        <strong>{(revenue?.week || 0).toLocaleString('vi-VN')} đ</strong>
                      </div>
                    </div>
                  </div>

                  <div className="time-stat-card stat-month">
                    <div className="time-stat-header">
                      <BarChartOutlined style={{ fontSize: 20 }} />
                      <span>Tháng này</span>
                    </div>
                    <div className="time-stat-content">
                      <div className="time-stat-item">
                        <span>Số lượng đơn:</span>
                        <strong>{orderCounts?.month || 0}</strong>
                      </div>
                      <div className="time-stat-item">
                        <span>Thu nhập:</span>
                        <strong>{(revenue?.month || 0).toLocaleString('vi-VN')} đ</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Doanh thu theo tháng */}
              {stats && (
                <section className="chart-section">
                  <div className="chart-header">
                    <h2 className="section-title">Doanh thu theo tháng</h2>
                    <Button 
                      type="primary" 
                      icon={<DownloadOutlined />} 
                      onClick={handleExportExcel}
                      disabled={statsLoading}
                    >
                      Xuất Excel
                    </Button>
                  </div>
                  <Card>
                    {statsLoading ? (
                      <div className="loading-spinner">Đang tải dữ liệu...</div>
                    ) : (
                      <Bar data={getMonthlyChartData()} options={chartOptions} />
                    )}
                  </Card>
                </section>
              )}

              {/* Sản phẩm bán chạy */}
              <section className="best-sellers-section">
                <Card title="Sản phẩm bán chạy" className="best-sellers-card">
                  <div className="period-selector">
                    <select 
                      value={bestSellersPeriod} 
                      onChange={(e) => setBestSellersPeriod(e.target.value)}
                    >
                      <option value="all">Tất cả thời gian</option>
                      <option value="month">Tháng này</option>
                      <option value="week">Tuần này</option>
                    </select>
                  </div>

                  {bestSellersLoading ? (
                    <div className="loading-spinner">Đang tải dữ liệu...</div>
                  ) : bestSellers.length === 0 ? (
                    <div className="empty-state">Chưa có dữ liệu sản phẩm bán chạy</div>
                  ) : (
                    <div className="best-sellers-list">
                      {getDisplayedBestSellers().map((item, index) => (
                        <div key={item._id} className="best-seller-item">
                          <div className="rank-badge">
                            <span className={`rank-badge-item rank-${index + 1}`}>
                              #{index + 1}
                            </span>
                          </div>
                          <div className="product-image">
                            <img 
                              src={item.product?.images?.[0] || 'https://via.placeholder.com/60x60?text=Product'} 
                              alt={item.product?.name || 'Product'} 
                            />
                          </div>
                          <div className="product-info">
                            <div className="product-name">{item.product?.name || item.productName}</div>
                            <div className="product-price">
                              {(item.product?.salePrice || item.product?.price || 0).toLocaleString('vi-VN')}₫
                            </div>
                            <div className="product-stock">
                              Tồn kho: {item.product?.stock || 0}
                            </div>
                          </div>
                          <div className="sales-stats">
                            <div className="total-sold">
                              {item.totalSold} đã bán
                            </div>
                            <div className="total-revenue">
                              {(item.totalRevenue || 0).toLocaleString('vi-VN')}₫
                            </div>
                          </div>
                        </div>
                      ))}
                      
                      {bestSellers.length > 4 && (
                        <div className="section-actions">
                          <button className="btn-outline" onClick={() => setBestSellersExpanded(!bestSellersExpanded)}>
                            {bestSellersExpanded ? 'Thu gọn' : 'Xem tất cả'} ({bestSellers.length} sản phẩm)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </section>
            </div>
          )}

          {activeMenu === 'products' && (
            <div className="products-content">
              <form className="form-product" onSubmit={onSubmit}>
                <div className="full">
                  <label>Tên sản phẩm</label>
                  <input value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})} required />
                </div>
                <div>
                  <label>Giá gốc</label>
                  <input type="number" value={form.price} onChange={(e)=>setForm({...form,price:e.target.value})} />
                </div>
                <div>
                  <label>Giá khuyến mãi</label>
                  <input type="number" value={form.salePrice} onChange={(e)=>setForm({...form,salePrice:e.target.value})} />
                </div>
                <div className="full">
                  <label>Ảnh sản phẩm</label>
                  <input value={form.image} onChange={(e)=>setForm({...form,image:e.target.value})} placeholder="URL ảnh" />
                </div>
                <div>
                  <label>Danh mục</label>
                  <input value={form.category} onChange={(e)=>setForm({...form,category:e.target.value})} />
                </div>
                <div>
                  <label>Tồn kho</label>
                  <input type="number" value={form.stock} onChange={(e)=>setForm({...form,stock:e.target.value})} />
                </div>
                <div>
                  <label>Màu sắc</label>
                  <input value={form.colors} onChange={(e)=>setForm({...form,colors:e.target.value})} placeholder="Đen, Trắng…" />
                </div>
                <div>
                  <label>Kích thước</label>
                  <input value={form.sizes} onChange={(e)=>setForm({...form,sizes:e.target.value})} placeholder="S, M, L…" />
                </div>
                <div className="full">
                  <label>Mô tả sản phẩm</label>
                  <textarea rows="4" value={form.description} onChange={(e)=>setForm({...form,description:e.target.value})} />
                </div>
                <div className="full">
                  <label>
                    <input type="checkbox" checked={form.isActive} onChange={(e)=>setForm({...form,isActive:e.target.checked})} />
                    Hiển thị sản phẩm
                  </label>
                </div>
                <div className="actions">
                  <button type="submit" className="btn-primary">{saving ? "Đang lưu…" : (form.id?"Cập nhật":"Thêm sản phẩm")}</button>
                  {form.id && <button className="btn-outline" onClick={()=>setForm(empty)}>Hủy</button>}
                </div>
              </form>

              <div className="category-filter">
                <h3>Phân loại sản phẩm</h3>
                <div className="filter-buttons">
                  <button 
                    className={`filter-btn ${selectedCategory === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedCategory('all')}
                  >
                    Tất cả ({items.length})
                  </button>
                  {getCategories().map(category => {
                    const count = items.filter(item => item.category === category).length;
                    return (
                      <button 
                        key={category}
                        className={`filter-btn ${selectedCategory === category ? 'active' : ''}`}
                        onClick={() => setSelectedCategory(category)}
                      >
                        {category} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="products-grid admin-grid">
                {getDisplayedProducts().map(p => (
                  <div key={p.id || p._id} className="product-card">
                    <img src={p.images?.[0] || 'https://via.placeholder.com/400x400?text=Product'} alt={p.name || 'product'} />
                    <div className="product-name">{p.name}</div>
                    <div className="product-price">
                      {(p.salePrice ?? p.price).toLocaleString('vi-VN')}₫ {p.salePrice && <span className="old">{p.price.toLocaleString('vi-VN')}₫</span>}
                    </div>
                    <div className="product-stock">
                      {Number(p.stock) === 0 ? (
                        <span className="badge-product">Hết hàng</span>
                      ) : (
                        <span>{p.stockStatus}</span>
                      )}
                    </div>
                    <div className="product-actions">
                      <button type="button" className="btn-edit" onClick={() => onEdit(p)}>Sửa</button>
                      <button type="button" className="btn-delete" onClick={() => onDelete(p.id || p._id)}>Xóa</button>
                    </div>
                  </div>
                ))}
              </div>
              
              {getFilteredProducts().length > 8 && (
                <div className="section-actions">
                  <button className="btn-outline" onClick={() => setExpanded(!expanded)}>
                    {expanded ? 'Thu gọn' : 'Xem tất cả'} ({getFilteredProducts().length} sản phẩm)
                  </button>
                </div>
              )}
              
              {loading && (
                <div className="loading-spinner">Đang tải sản phẩm...</div>
              )}
              
              {!loading && getDisplayedProducts().length === 0 && (
                <div className="empty-state">Không có sản phẩm nào</div>
              )}
            </div>
          )}

          {activeMenu === 'orders' && (
            <div className="orders-content">
              {ordersLoading ? (
                <div className="loading-spinner">Đang tải đơn hàng...</div>
              ) : orders.length === 0 ? (
                <div className="empty-state">Chưa có đơn hàng nào</div>
              ) : (
                <>
                  <div className="orders-list">
                    {getDisplayedOrders().map(o => {
                      const orderId = o.id||o._id;
                      const showConfirm = o.status==='Chờ xác nhận';
                      const showShip = o.status==='Đã xác nhận';
                      const showCancel = !['Đã hủy','Đã giao','Đang giao hàng'].includes(o.status);
                      // Map paymentStatus: PENDING/PAID/FAILED -> Chờ thanh toán/Đã thanh toán/Thanh toán thất bại
                      const paymentStatusText = o.paymentStatus === 'PAID' ? 'Đã thanh toán' 
                        : o.paymentStatus === 'PENDING' ? 'Chờ thanh toán'
                        : o.paymentStatus === 'FAILED' ? 'Thanh toán thất bại'
                        : o.paymentStatus || 'Chờ thanh toán';
                      // Show payment button if not paid (PAID) or not already "Đã thanh toán"
                      const showPayment = o.paymentStatus !== 'PAID' && o.paymentStatus !== 'Đã thanh toán';
                      return (
                        <div key={orderId} className="order-card">
                          <div className="order-header">
                            <div><b>Mã đơn:</b> {orderId}</div>
                            <div><b>Ngày:</b> {new Date(o.createdAt).toLocaleString('vi-VN')}</div>
                          </div>
                          <div className="order-status">
                            <span><b>Thanh toán:</b> {o.paymentMethod} ({paymentStatusText})</span>
                            <span><b>Trạng thái:</b> {getStatusBadge(o.status)}</span>
                            <span><b>Tổng tiền:</b> {o.totalAmount.toLocaleString('vi-VN')}₫</span>
                          </div>
                          {o.shipping && (() => {
                            // Get address names - prefer stored name, then fetched name, fallback to code
                            const provinceName = o.shipping.provinceName || addressNames[`province_${o.shipping.province}`] || null;
                            const districtName = o.shipping.districtName || addressNames[`district_${o.shipping.district}`] || null;
                            const wardName = o.shipping.wardName || addressNames[`ward_${o.shipping.ward}`] || null;
                            
                            return (
                              <div className="shipping-info">
                                <h4>Địa chỉ giao hàng</h4>
                                <p><strong>Người nhận:</strong> {o.shipping.name}</p>
                                <p><strong>Địa chỉ:</strong> {o.shipping.address}</p>
                                {wardName && <p><strong>Phường/Xã:</strong> {wardName}</p>}
                                {districtName && <p><strong>Quận/Huyện:</strong> {districtName}</p>}
                                {provinceName && <p><strong>Tỉnh/TP:</strong> {provinceName}</p>}
                                {/* Only show code as fallback if we couldn't fetch name */}
                                {!wardName && o.shipping.ward && <p><strong>Phường/Xã:</strong> {o.shipping.ward}</p>}
                                {!districtName && o.shipping.district && <p><strong>Quận/Huyện:</strong> {o.shipping.district}</p>}
                                {!provinceName && o.shipping.province && <p><strong>Tỉnh/TP:</strong> {o.shipping.province}</p>}
                                <p><strong>Số điện thoại:</strong> {o.shipping.phone}</p>
                              </div>
                            );
                          })()}
                          <div className="order-actions">
                            {showConfirm && <button className="btn-outline" onClick={()=>updateOrderStatus(orderId,{status:"Đã xác nhận"})}>Xác nhận</button>}
                            {showShip && <button className="btn-outline" onClick={()=>updateOrderStatus(orderId,{status:"Đang giao hàng"})}>Giao hàng</button>}
                            {showCancel && <button className="btn-danger" onClick={()=>handleCancel(o)}>Hủy đơn</button>}
                            {showPayment && <button className="btn-outline" onClick={()=>updateOrderStatus(orderId,{paymentStatus:"Đã thanh toán"})}>Đánh dấu đã thanh toán</button>}
                          </div>
                          <div className="order-items">
                            {o.items.map((it,idx)=>(
                              <div key={idx} className="order-item">
                                <div className="item-image"><img src={it.image} alt={it.name} /></div>
                                <div className="item-info"><div>{it.name}</div><div className="meta">Màu: {it.color||'-'} | Size: {it.size||'-'}</div></div>
                                <div className="item-qty">x{it.quantity}</div>
                                <div className="item-price">{(it.price*it.quantity).toLocaleString('vi-VN')}₫</div>
                              </div>
                            ))}
                          </div>
                          {o.status==='Đã hủy' && <div className="order-cancel"><b>Lý do hủy:</b> {o.cancelReason} ({o.cancelledBy})</div>}
                        </div>
                      );
                    })}
                  </div>
                  
                  {orders.length > 5 && (
                    <div className="section-actions">
                      <button className="btn-outline" onClick={() => setOrdersExpanded(!ordersExpanded)}>
                        {ordersExpanded ? 'Thu gọn' : 'Xem tất cả'} ({orders.length} đơn hàng)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeMenu === 'users' && (
            <div className="users-content">
              {usersLoading ? (
                <div className="loading-spinner">Đang tải danh sách người dùng...</div>
              ) : (
                <>
                  {/* Search and Filter */}
                  <div className="users-filters" style={{ marginBottom: 20, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      placeholder="Tìm kiếm theo tên hoặc email..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      style={{ flex: 1, minWidth: 200, padding: '8px 12px', border: '1px solid #d9d9d9', borderRadius: 6 }}
                    />
                    <select
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value)}
                      style={{ padding: '8px 12px', border: '1px solid #d9d9d9', borderRadius: 6 }}
                    >
                      <option value="">Tất cả vai trò</option>
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>

                  {/* Users List */}
                  <div className="users-list">
                    {users.length === 0 ? (
                      <div className="empty-state">Không có người dùng nào</div>
                    ) : (
                      users.map((u) => (
                        <div key={u.id || u._id} className="user-card" style={{
                          padding: 16,
                          border: '1px solid #e8e8e8',
                          borderRadius: 8,
                          marginBottom: 12,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          backgroundColor: '#fff'
                        }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>
                              {u.name}
                            </div>
                            <div style={{ color: '#666', fontSize: 14, marginBottom: 4 }}>
                              {u.email}
                            </div>
                            <div>
                              <span style={{
                                padding: '2px 8px',
                                borderRadius: 4,
                                fontSize: 12,
                                backgroundColor: u.role === 'admin' ? '#ff4d4f' : '#52c41a',
                                color: '#fff'
                              }}>
                                {u.role === 'admin' ? 'Admin' : 'User'}
                              </span>
                              <span style={{ marginLeft: 12, color: '#999', fontSize: 12 }}>
                                Đăng ký: {new Date(u.createdAt).toLocaleDateString('vi-VN')}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button
                              className="btn-outline"
                              onClick={() => handleEditUser(u)}
                              style={{ padding: '6px 16px' }}
                            >
                              Sửa
                            </button>
                            <button
                              className="btn-danger"
                              onClick={() => handleDeleteUser(u.id || u._id)}
                              style={{ padding: '6px 16px' }}
                              disabled={String(u.id || u._id) === String(user?.id || user?._id)}
                            >
                              Xóa
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {/* User Form Modal */}
              {userFormVisible && (
                <div className="modal-overlay" style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: 'rgba(0,0,0,0.5)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 1000
                }} onClick={() => setUserFormVisible(false)}>
                  <div className="modal-content" style={{
                    backgroundColor: '#fff',
                    padding: 24,
                    borderRadius: 8,
                    width: '90%',
                    maxWidth: 500,
                    maxHeight: '90vh',
                    overflow: 'auto'
                  }} onClick={(e) => e.stopPropagation()}>
                    <h3 style={{ marginBottom: 20 }}>Cập nhật người dùng</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div>
                        <label style={{ display: 'block', marginBottom: 4, fontWeight: 500 }}>Tên</label>
                        <input
                          type="text"
                          value={userForm.name}
                          onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9d9d9', borderRadius: 6 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: 4, fontWeight: 500 }}>Email</label>
                        <input
                          type="email"
                          value={userForm.email}
                          onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9d9d9', borderRadius: 6 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: 4, fontWeight: 500 }}>Vai trò</label>
                        <select
                          value={userForm.role}
                          onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9d9d9', borderRadius: 6 }}
                        >
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: 4, fontWeight: 500 }}>
                          Mật khẩu mới (để trống nếu không đổi)
                        </label>
                        <input
                          type="password"
                          value={userForm.password}
                          onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                          placeholder="Tối thiểu 6 ký tự"
                          style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9d9d9', borderRadius: 6 }}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                        <button
                          className="btn-outline"
                          onClick={() => {
                            setUserFormVisible(false);
                            setUserForm({ id: null, name: '', email: '', role: 'user', password: '' });
                          }}
                          disabled={saving}
                        >
                          Hủy
                        </button>
                        <button
                          className="btn-primary"
                          onClick={handleSaveUser}
                          disabled={saving}
                          style={{ padding: '8px 16px' }}
                        >
                          {saving ? 'Đang lưu...' : 'Lưu'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </main>
    </div>
  );
}