// routes/paypal.js
import express from 'express';
import paypal from '@paypal/checkout-server-sdk';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { Order } from '../models/Order.js';

const router = express.Router();


function environment() {
  const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  const mode = process.env.PAYPAL_MODE?.trim() || 'sandbox';

  if (!clientId || !clientSecret) {
    console.error('❌ PayPal credentials chưa được cấu hình trong .env file!');
    console.error('Cần có: PAYPAL_CLIENT_ID và PAYPAL_CLIENT_SECRET');
    return null;
  }

  if (mode === 'production') {
    return new paypal.core.LiveEnvironment(clientId, clientSecret);
  } else {
    return new paypal.core.SandboxEnvironment(clientId, clientSecret);
  }
}

// Create PayPal client
function client() {
  const env = environment();
  if (!env) {
    return null;
  }
  return new paypal.core.PayPalHttpClient(env);
}

router.post('/create-payment/:orderId', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const paypalClient = client();

    if (!paypalClient) {
      return res.status(500).json({
        success: false,
        message: 'PayPal chưa được cấu hình. Vui lòng thêm PAYPAL_CLIENT_ID và PAYPAL_CLIENT_SECRET vào file .env và restart server.'
      });
    }

    // Validate orderId
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: 'Order ID không hợp lệ'
      });
    }

    const order = await Order.findById(orderId).populate('user');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy đơn hàng'
      });
    }


    if (order.user._id.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Không có quyền truy cập đơn hàng này'
      });
    }

    // Check payment method
    if (order.paymentMethod !== 'PAYPAL') {
      return res.status(400).json({
        success: false,
        message: 'Đơn hàng này không sử dụng phương thức thanh toán PayPal'
      });
    }

    // Convert VND to USD (1 USD ≈ 25,000 VND)
    const amountInVND = order.totalAmount;
    const amountInUSD = (amountInVND / 25000).toFixed(2);

    if (parseFloat(amountInUSD) < 0.01) {
      return res.status(400).json({
        success: false,
        message: 'Số tiền quá nhỏ để thanh toán qua PayPal (tối thiểu $0.01)'
      });
    }

    const request = new paypal.orders.OrdersCreateRequest();
    request.prefer('return=representation');
    request.requestBody({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: orderId,
          description: `Đơn hàng #${orderId}`,
          amount: {
            currency_code: 'USD',
            value: amountInUSD
          }
        }
      ],
      application_context: {
        brand_name: 'Shop Quần Áo',
        landing_page: 'BILLING',
        user_action: 'PAY_NOW',
        return_url: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/checkout/success`,
        cancel_url: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/checkout`
      }
    });

    const response = await paypalClient.execute(request);

    if (response.statusCode === 201) {
      const paypalOrderId = response.result.id;

      await Order.findByIdAndUpdate(orderId, {
        paypalOrderId: paypalOrderId,
        paymentStatus: 'PENDING'
      });

      return res.json({
        success: true,
        paypalOrderId: paypalOrderId,
        approvalUrl: response.result.links.find(link => link.rel === 'approve')?.href
      });
    } else {
      console.error('❌ PayPal create order failed:', response);
      return res.status(500).json({
        success: false,
        message: 'Không tạo được PayPal order.',
        details: response.result || response
      });
    }
  } catch (error) {
    console.error('❌ PayPal create payment error:', error);
    
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message || 'Lỗi khi tạo PayPal order',
        details: error.result || error
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi xử lý thanh toán PayPal',
      error: error.message
    });
  }
});


router.post('/capture-payment/:orderId', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const { paypalOrderId } = req.body;

    const paypalClient = client();

    if (!paypalClient) {
      return res.status(500).json({
        success: false,
        message: 'PayPal chưa được cấu hình'
      });
    }

    if (!paypalOrderId) {
      return res.status(400).json({
        success: false,
        message: 'Thiếu PayPal Order ID'
      });
    }


    const order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy đơn hàng'
      });
    }


    if (order.user.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Không có quyền truy cập đơn hàng này'
      });
    }

    const request = new paypal.orders.OrdersCaptureRequest(paypalOrderId);
    request.requestBody({});

    const response = await paypalClient.execute(request);

    if (response.statusCode === 201) {
      const capture = response.result.purchase_units[0].payments.captures[0];
      const transactionId = capture.id;
      const status = capture.status;


      await Order.findByIdAndUpdate(orderId, {
        paypalTransactionId: transactionId,
        paypalInfo: response.result,
        paymentStatus: status === 'COMPLETED' ? 'PAID' : 'FAILED',
        status: status === 'COMPLETED' ? 'Chờ xác nhận' : 'Chưa thanh toán',
        'paymentDetails.transactionId': transactionId,
        'paymentDetails.paymentMethod': 'PAYPAL',
        'paymentDetails.paymentDate': new Date()
      });

      return res.json({
        success: true,
        status: status,
        transactionId: transactionId,
        order: await Order.findById(orderId)
      });
    } else {
      console.error('❌ PayPal capture failed:', response);
      return res.status(500).json({
        success: false,
        message: 'Không thể xác nhận thanh toán PayPal',
        details: response.result || response
      });
    }
  } catch (error) {
    console.error('❌ PayPal capture error:', error);
    
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message || 'Lỗi khi xác nhận thanh toán PayPal',
        details: error.result || error
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi xử lý thanh toán PayPal',
      error: error.message
    });
  }
});

export default router;

