import { useEffect, useMemo, useState, useRef } from "react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import { useCart } from "../state/CartContext.jsx";
import api from "../utils/api";
import "./Checkout.css";

// PayPal Client ID
const PAYPAL_CLIENT_ID = "AfJKpbkU5q89jc3FIbXmvP7RjwpYiUMLaQ3lACheYbKFTBldeb-7oQ2_N-N3o58aNagQlMdxSUTjdKlv";

export default function CheckoutFull() {
  const location = useLocation();
  const { fetchCart } = useCart();

  const selectedProducts = location.state?.selectedProducts || [];
  const user = JSON.parse(localStorage.getItem("user")) || {};

  const [shipping, setShipping] = useState({
    name: user.name || "",
    phone: user.phone || "",
    province: "",
    district: "",
    ward: "",
    address: "",
  });

  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(null);
  const [paypalOrderId, setPaypalOrderId] = useState(null);
  const [paypalSDKLoaded, setPaypalSDKLoaded] = useState(false);
  const paypalButtonRef = useRef(null);
  const paypalButtonsInstance = useRef(null);
  const navigate = useNavigate();

  const [provinces, setProvinces] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [wards, setWards] = useState([]);

  const total = useMemo(
    () =>
      selectedProducts.reduce(
        (sum, item) =>
          sum +
          (item.salePrice ? item.salePrice : item.price) * item.quantity,
        0
      ),
    [selectedProducts]
  );

  // -----------------------------------------
  // LOAD PROVINCES
  // -----------------------------------------
  useEffect(() => {
    fetch("https://provinces.open-api.vn/api/?depth=1")
      .then((res) => res.json())
      .then((data) => setProvinces(data));
  }, []);

  useEffect(() => {
    if (!shipping.province) return;
    fetch(`https://provinces.open-api.vn/api/p/${shipping.province}?depth=2`)
      .then((res) => res.json())
      .then((data) => {
        setDistricts(data.districts || []);
        setWards([]);
      });
  }, [shipping.province]);

  useEffect(() => {
    if (!shipping.district) return;
    fetch(`https://provinces.open-api.vn/api/d/${shipping.district}?depth=2`)
      .then((res) => res.json())
      .then((data) => setWards(data.wards || []));
  }, [shipping.district]);

  // Load PayPal SDK
  useEffect(() => {
    if (window.paypal) {
      setPaypalSDKLoaded(true);
      return;
    }

    const script = document.createElement('script');
    script.src = `https://www.paypal.com/sdk/js?client-id=${PAYPAL_CLIENT_ID}&currency=USD`;
    script.async = true;
    script.onload = () => {
      console.log('✅ PayPal SDK loaded');
      setPaypalSDKLoaded(true);
    };
    script.onerror = () => {
      console.error('❌ Failed to load PayPal SDK');
      setError('Không thể tải PayPal SDK. Vui lòng thử lại.');
    };
    document.body.appendChild(script);

    return () => {
      // Cleanup
      if (document.body.contains(script)) {
        document.body.removeChild(script);
      }
    };
  }, []);

  // Render PayPal button when order is created and payment method is PayPal
  useEffect(() => {
    console.log('🔄 PayPal button useEffect triggered:', {
      paypalSDKLoaded,
      hasPayPal: !!window.paypal,
      paymentMethod,
      paypalOrderId,
      hasContainer: !!paypalButtonRef.current
    });

    // Điều kiện để render PayPal button
    if (paymentMethod !== 'PAYPAL' || !paypalOrderId) {
      console.log('⏸️ Skipping PayPal button render:', {
        isPayPal: paymentMethod === 'PAYPAL',
        hasOrderId: !!paypalOrderId
      });
      return;
    }

    // Đợi PayPal SDK load
    if (!paypalSDKLoaded || !window.paypal) {
      console.log('⏳ Waiting for PayPal SDK to load...');
      return;
    }

    // Đợi container có trong DOM
    if (!paypalButtonRef.current) {
      console.log('⏳ Waiting for PayPal container...');
      // Retry sau 100ms
      const timer = setTimeout(() => {
        if (paypalButtonRef.current && window.paypal && window.paypal.Buttons) {
          renderPayPalButton();
        }
      }, 100);
      return () => clearTimeout(timer);
    }

    renderPayPalButton();

    function renderPayPalButton() {
      const container = paypalButtonRef.current;
      if (!container) {
        console.error('❌ PayPal container not found');
        return;
      }

      // Clear previous button
      if (paypalButtonsInstance.current) {
        try {
          paypalButtonsInstance.current.close();
        } catch (e) {
          console.warn('⚠️ Error closing PayPal button:', e);
        }
        paypalButtonsInstance.current = null;
      }

      // Clear container
      container.innerHTML = '';

      console.log('🎨 Rendering PayPal button vào container...');
      console.log('Container details:', {
        exists: !!container,
        id: container.id,
        className: container.className
      });

      // Render PayPal button
      if (window.paypal && window.paypal.Buttons) {
        const buttons = window.paypal.Buttons({
          createOrder: async (data, actions) => {
            try {
              console.log('🔄 Creating PayPal order for orderId:', paypalOrderId);
              const response = await api.post(`/paypal/create-payment/${paypalOrderId}`);
              
              if (!response.data.success) {
                throw new Error(response.data.message || 'Không tạo được PayPal order');
              }

              console.log('✅ PayPal order created:', response.data.paypalOrderId);
              return response.data.paypalOrderId;
            } catch (error) {
              console.error('❌ PayPal create order error:', error);
              setError(error.response?.data?.message || error.message || 'Lỗi khi tạo PayPal order');
              throw error;
            }
          },
          onApprove: async (data, actions) => {
            try {
              console.log('🔄 Capturing PayPal payment for orderId:', paypalOrderId);
              const response = await api.post(`/paypal/capture-payment/${paypalOrderId}`, {
                paypalOrderId: data.orderID
              });

              if (!response.data.success) {
                throw new Error(response.data.message || 'Không thể xác nhận thanh toán');
              }

              console.log('✅ PayPal payment captured:', response.data);
              setOrder(response.data.order);
              await fetchCart();
              navigate('/orders');
            } catch (error) {
              console.error('❌ PayPal capture error:', error);
              setError(error.response?.data?.message || error.message || 'Lỗi khi xác nhận thanh toán');
            }
          },
          onError: (err) => {
            console.error('❌ PayPal button error:', err);
            setError('Lỗi khi xử lý thanh toán PayPal. Vui lòng thử lại.');
          },
          onCancel: () => {
            console.log('⚠️ PayPal payment cancelled');
            setError('');
          }
        });

        if (buttons && container) {
          buttons.render(container).then((instance) => {
            console.log('✅ PayPal button rendered successfully');
            paypalButtonsInstance.current = instance;
          }).catch((err) => {
            console.error('❌ Error rendering PayPal button:', err);
            setError('Không thể hiển thị nút PayPal. Vui lòng thử lại.');
          });
        }
      } else {
        console.error('❌ PayPal.Buttons not available');
        setError('PayPal SDK chưa sẵn sàng. Vui lòng tải lại trang.');
      }
    }

    return () => {
      if (paypalButtonsInstance.current) {
        try {
          paypalButtonsInstance.current.close();
        } catch (e) {
          // Ignore cleanup errors
        }
        paypalButtonsInstance.current = null;
      }
    };
  }, [paypalSDKLoaded, paymentMethod, paypalOrderId, navigate, fetchCart]);


  // -----------------------------------------
  // ĐẶT HÀNG
  // -----------------------------------------
  const handlePlaceOrder = async () => {
    if (
      !shipping.name ||
      !shipping.phone ||
      !shipping.province ||
      !shipping.district ||
      !shipping.ward ||
      !shipping.address
    ) {
      setError("Vui lòng nhập đầy đủ thông tin giao hàng");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const normalizedItems = selectedProducts.map((item) => ({
        productId:
          item.productId?._id || item.productId || item._id || "",
        quantity: Number(item.quantity) || 1,
        color: item.color || "",
        size: item.size || "",
        salePrice: item.salePrice || item.price,
      }));

      console.log("📤 Creating order with data:", {
        items: normalizedItems,
        itemsCount: normalizedItems.length,
        paymentMethod,
        shipping: {
          name: shipping.name,
          phone: shipping.phone,
          province: shipping.province,
          district: shipping.district,
          ward: shipping.ward,
          address: shipping.address
        }
      });

      // Validate items trước khi gửi
      if (!normalizedItems || normalizedItems.length === 0) {
        throw new Error("Không có sản phẩm nào được chọn");
      }

      for (let i = 0; i < normalizedItems.length; i++) {
        const item = normalizedItems[i];
        if (!item.productId) {
          throw new Error(`Sản phẩm thứ ${i + 1} không có ID`);
        }
        if (!item.quantity || item.quantity <= 0) {
          throw new Error(`Sản phẩm thứ ${i + 1} có số lượng không hợp lệ`);
        }
      }

      const { data: orderData } = await api.post("/orders", {
        items: normalizedItems,
        paymentMethod,
        shipping,
      });

      if (!orderData) {
        throw new Error("Không nhận được phản hồi từ server");
      }

      if (!orderData.success) {
        throw new Error(orderData.message || "Không thể tạo đơn hàng");
      }

      if (!orderData.order) {
        throw new Error("Không nhận được dữ liệu đơn hàng từ server");
      }

      // Lấy orderId - có thể là _id hoặc id (do transform trong model)
      let orderId = orderData.order._id || orderData.order.id;
      
      if (!orderId) {
        console.error("❌ Order response không có ID:", orderData);
        throw new Error("Không tìm thấy ID đơn hàng");
      }

      // Đảm bảo orderId là string (có thể là ObjectId object)
      if (typeof orderId !== 'string') {
        orderId = String(orderId);
      }

      console.log("✅ Order created successfully:", {
        orderId,
        orderIdType: typeof orderId,
        paymentMethod,
        fullOrderData: orderData.order
      });

      // Handle payment method
      if (paymentMethod === 'PAYPAL') {
        // For PayPal, set orderId and let PayPal button handle payment
        console.log('✅ PayPal order created, setting paypalOrderId:', orderId);
        setPaypalOrderId(orderId);
        // Không set order ngay, đợi PayPal payment hoàn tất
        setLoading(false);
        // PayPal button sẽ tự động render sau khi paypalOrderId được set
      } else {
        // For COD, just set order
        setOrder(orderData.order);
        await fetchCart();
        setLoading(false);
      }
    } catch (err) {
      console.error("❌ ERROR ORDER:", err);
      console.error("Error details:", {
        status: err.response?.status,
        statusText: err.response?.statusText,
        data: err.response?.data,
        message: err.message
      });
      
      let errorMessage = "Không thể tạo đơn hàng.";
      
      if (err.response?.status === 400) {
        errorMessage = err.response?.data?.message || "Dữ liệu không hợp lệ. Vui lòng kiểm tra lại thông tin.";
        if (err.response?.data?.received) {
          console.error("Received data:", err.response.data.received);
        }
      } else if (err.response?.status === 401) {
        errorMessage = "Bạn cần đăng nhập để đặt hàng.";
      } else if (err.response?.status === 500) {
        errorMessage = "Lỗi máy chủ. Vui lòng thử lại sau.";
      } else {
        errorMessage = err.response?.data?.message || err.message || errorMessage;
      }
      
      setError(errorMessage);
      setLoading(false);
    }
  };

  // -----------------------------------------
  // HIỂN THỊ SAU KHI ĐẶT HÀNG
  // -----------------------------------------
  if (order) {
    return (
      <div className="order-success-container">
        <div className="order-success-card">
          <h2>Đơn hàng</h2>
          <p>Mã đơn: {order._id}</p>
          <p>Thanh toán: {order.paymentStatus}</p>
          <p>Trạng thái đơn: {order.status}</p>

          {order.shipping && (
            <div className="shipping-info">
              <h3>Địa chỉ giao hàng</h3>
              <p><strong>Người nhận:</strong> {order.shipping.name}</p>
              <p><strong>Địa chỉ:</strong> {order.shipping.address}</p>
              
              <p><strong>Số điện thoại:</strong> {order.shipping.phone}</p>
            </div>
          )}

          <div className="order-action">
            <Link to="/orders" className="btn btn-primary">Xem đơn hàng</Link>
            <Link to="/" className="btn btn-outline">Tiếp tục mua sắm</Link>
          </div>
        </div>
      </div>
    );
  }

  // -----------------------------------------
  // RETURN UI CHÍNH
  // -----------------------------------------
  return (
    <div className="checkout-page container">
      <h1>Thông tin đặt hàng</h1>
      {error && <p className="error">{error}</p>}

      {/* SHIPPING */}
      <div className="checkout-shipping card">
        <label>Họ và tên</label>
        <input
          value={shipping.name}
          onChange={(e) => setShipping({ ...shipping, name: e.target.value })}
        />

        <label>Số điện thoại</label>
        <input
          value={shipping.phone}
          onChange={(e) => setShipping({ ...shipping, phone: e.target.value })}
        />

        <select
  value={shipping.province}
  onChange={(e) => {
    const selected = provinces.find(p => p.code == e.target.value);
    setShipping({
      ...shipping,
      province: selected.code,      // ✔ Lưu code để fetch API
      provinceName: selected.name   // ✔ Lưu tên để submit
    });
  }}
>
  <option value="">Chọn tỉnh</option>
  {provinces.map((p) => (
    <option key={p.code} value={p.code}>{p.name}</option>
  ))}
</select>


        <label>Quận / Huyện</label>
<select
  value={shipping.district}
  disabled={!shipping.province}
  onChange={(e) => {
    const selected = districts.find(d => d.code == e.target.value);
    setShipping({
      ...shipping,
      district: selected.code,      // ✔ đúng để fetch API
      districtName: selected.name 
    });
  }}
>
  <option value="">Chọn huyện</option>
  {districts.map((d) => (
    <option key={d.code} value={d.code}>{d.name}</option>
  ))}
</select>


        <label>Phường / Xã</label>
<select
  value={shipping.ward}
  disabled={!shipping.district}
  onChange={(e) => {
    const selected = wards.find(w => w.code == e.target.value);
    setShipping({
      ...shipping,
      ward: selected.code,     // ✔ dùng đúng code
      wardName: selected.name
    });
  }}
>
  <option value="">Chọn xã</option>
  {wards.map((w) => (
    <option key={w.code} value={w.code}>{w.name}</option>
  ))}
</select>


        <label>Số nhà, đường</label>
        <input
          value={shipping.address}
          onChange={(e) =>
            setShipping({ ...shipping, address: e.target.value })
          }
        />
      </div>

      {/* SUMMARY */}
      <div className="checkout-summary card">
        <h3>Đơn hàng của bạn</h3>

        <div className="order-items">
          {selectedProducts.map((item, index) => (
            <div key={index} className="order-item">
              <div className="item-image">
                <img src={item.image} alt={item.name} />
              </div>

              <div className="item-info">
                <div className="item-name">{item.name}</div>
                <div className="item-details">
                  <span>Giá: {(item.salePrice || item.price).toLocaleString("vi-VN")}₫</span>
                  <span>Số lượng: {item.quantity}</span>
                  <span>
                    Thành tiền:{" "}
                    {((item.salePrice || item.price) * item.quantity).toLocaleString("vi-VN")}₫
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="order-total">
          <strong>Tổng cộng: {total.toLocaleString("vi-VN")}₫</strong>
        </div>

        {/* PAYMENT METHOD */}
        <div style={{ marginTop: "15px", padding: "10px", backgroundColor: "#f5f5f5", borderRadius: "5px" }}>
          <h4 style={{ marginBottom: "10px" }}>Phương thức thanh toán</h4>
          
          <label style={{ display: "block", marginBottom: "10px", cursor: "pointer" }}>
            <input
              type="radio"
              value="COD"
              checked={paymentMethod === "COD"}
              onChange={() => {
                setPaymentMethod("COD");
                setPaypalOrderId(null);
              }}
              style={{ marginRight: "8px" }}
            />
            Thanh toán khi nhận hàng (COD)
          </label>

          <label style={{ display: "block", cursor: "pointer" }}>
            <input
              type="radio"
              value="PAYPAL"
              checked={paymentMethod === "PAYPAL"}
              onChange={() => {
                setPaymentMethod("PAYPAL");
                setPaypalOrderId(null);
              }}
              style={{ marginRight: "8px" }}
            />
            Thanh toán PayPal
          </label>
        </div>

        {/* PayPal Button Container - Luôn render container khi chọn PayPal để tránh DOM issues */}
        {paymentMethod === "PAYPAL" && (
          <div style={{ marginTop: "15px", minHeight: "50px" }}>
            {!paypalOrderId ? (
              <p style={{ color: "#666", fontSize: "14px", padding: "10px", backgroundColor: "#f9f9f9", borderRadius: "5px" }}>
                Vui lòng click "Tạo đơn hàng và thanh toán PayPal" để tiếp tục
              </p>
            ) : (
              <>
                <div ref={paypalButtonRef} id="paypal-button-container" style={{ minHeight: "50px" }}></div>
                {!paypalSDKLoaded && (
                  <p style={{ color: "#666", fontSize: "14px", marginTop: "10px" }}>
                    ⏳ Đang tải PayPal SDK...
                  </p>
                )}
                {paypalSDKLoaded && !paypalButtonsInstance.current && (
                  <p style={{ color: "#ff6b6b", fontSize: "14px", marginTop: "10px" }}>
                    ⚠️ Đang khởi tạo nút PayPal...
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* Nút Đặt hàng - Chỉ hiện với COD */}
        {paymentMethod === "COD" && (
          <button
            className="btn-checkout"
            onClick={handlePlaceOrder}
            disabled={loading}
          >
            {loading ? "Đang xử lý..." : "Đặt hàng"}
          </button>
        )}

        {/* Nút Đặt hàng cho PayPal - Tạo order trước */}
        {paymentMethod === "PAYPAL" && !paypalOrderId && (
          <button
            className="btn-checkout"
            onClick={handlePlaceOrder}
            disabled={loading}
          >
            {loading ? "Đang xử lý..." : "Tạo đơn hàng và thanh toán PayPal"}
          </button>
        )}
      </div>
    </div>
  );
}
