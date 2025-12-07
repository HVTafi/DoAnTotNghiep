import mongoose from "mongoose";


const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    image: { type: String, default: "" },
    color: { type: String, default: "" },
    size: { type: String, default: "" },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);


const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    items: { type: [orderItemSchema], required: true },

    totalAmount: { type: Number, required: true, min: 0 },

  
    paymentMethod: {
      type: String,
      enum: ["COD", "PAYPAL"],
      required: true,
      default: "COD",
    },

    // Trạng thái thanh toán
    paymentStatus: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED"],
      default: "PENDING",
    },


    status: {
      type: String,
      enum: ["Chưa thanh toán", "Chờ xác nhận", "Đã xác nhận", "Đang giao hàng", "Đã giao", "Đã hủy"],
      default: "Chưa thanh toán",
    },

   
    shipping: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      address: { type: String, required: true },
      province: { type: String, default: "" },
      provinceName: { type: String, default: "" },
      district: { type: String, default: "" },
      districtName: { type: String, default: "" },
      ward: { type: String, default: "" },
      wardName: { type: String, default: "" },
    },

    cancelReason: { type: String, default: "" },
    cancelledBy: { type: String, enum: ["user", "admin", ""], default: "" },

    paymentDetails: {
      transactionId: { type: String, default: "" },
      paymentMethod: { type: String, default: "" },
      paymentDate: { type: Date },
    },

    // PayPal fields
    paypalOrderId: { type: String, default: "" },
    paypalTransactionId: { type: String, default: "" },
    paypalInfo: { type: mongoose.Schema.Types.Mixed, default: null },

  },
  { timestamps: true }
);

orderSchema.set("toJSON", {
  virtuals: true,
  versionKey: false,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
  },
});

export const Order =
  mongoose.models.Order || mongoose.model("Order", orderSchema);