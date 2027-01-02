import mongoose, { Schema } from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/**
 * Orders customers place from the WhatsApp cart (webhook message type "order").
 * Checkout after the cart: ADDRESS (ask in chat) -> PAYMENT (COD or Razorpay
 * link) -> DONE. Fulfilment: NEW -> CONFIRMED -> SHIPPED -> DELIVERED (or CANCELLED).
 */
const OrderItemSchema = new Schema(
  {
    productId: { type: String, required: true }, // Meta product_retailer_id (= Product._id)
    name: { type: String, default: "" },
    quantity: { type: Number, default: 1 },
    itemPrice: { type: Number, default: 0 },
    currency: { type: String, default: "INR" },
  },
  { _id: false }
);

const OrderEventSchema = new Schema(
  {
    at: { type: Date, default: Date.now },
    type: { type: String, required: true }, // created, address, payment, status, message, stock, note, error
    text: { type: String, default: "" },
    by: { type: String, default: "system" }, // system | customer | user id
  },
  { _id: false }
);

const StockIssueSchema = new Schema(
  {
    productId: String,
    name: String,
    requested: Number,
    available: Number,
  },
  { _id: false }
);

const OrderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderNumber: { type: String, default: null, index: true },
    phone: { type: String, required: true, index: true },
    customerName: { type: String, default: "" },
    whatsappMessageId: { type: String, required: true, unique: true },
    whatsappPhoneNumberId: { type: String, default: null },
    catalogId: { type: String, default: null },
    note: { type: String, default: "" }, // customer's note from the cart
    items: { type: [OrderItemSchema], default: [] },
    total: { type: Number, default: 0 },
    currency: { type: String, default: "INR" },

    status: {
      type: String,
      enum: ["NEW", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"],
      default: "NEW",
      index: true,
    },

    /* Checkout in chat */
    checkoutStep: {
      type: String,
      enum: ["ADDRESS", "PAYMENT", "DONE"],
      default: "ADDRESS",
      index: true,
    },
    address: { type: String, default: "" },
    addressAttempts: { type: Number, default: 0 },

    /* Payment */
    paymentMethod: { type: String, enum: ["COD", "ONLINE", null], default: null },
    paymentStatus: {
      type: String,
      enum: ["UNPAID", "PENDING", "PAID", "REFUNDED"],
      default: "UNPAID",
      index: true,
    },
    paymentLinkId: { type: String, default: null, index: true },
    paymentLinkUrl: { type: String, default: null },
    paymentId: { type: String, default: null },
    paidAt: { type: Date, default: null },

    /* Fulfilment */
    trackingNumber: { type: String, default: "" },
    trackingUrl: { type: String, default: "" },
    /** The parcel booked with a shipping app (lib/shipping/service.ts) */
    shipment: {
      type: new Schema(
        {
          app: String,
          state: { type: String, enum: ["booking", "booked", "failed", "unsure", "cancelled"] },
          attempt: Number,
          ref: String, // our order number in the shipping app
          bookedAt: Date,
          awb: String,
          courier: String,
          label: String,
          appOrderId: String,
          parcelId: String,
          price: Number,
          status: String, // in the courier's words
          checkAt: { type: Date, default: null }, // when to ask the courier next
        },
        { _id: false }
      ),
      default: undefined,
    },
    internalNote: { type: String, default: "" },

    /* Stock */
    stockApplied: { type: Boolean, default: false },
    stockIssues: { type: [StockIssueSchema], default: [] },

    events: { type: [OrderEventSchema], default: [] },
  },
  { timestamps: true }
);

OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index({ userId: 1, phone: 1, createdAt: -1 });

OrderSchema.index({ "shipment.state": 1, "shipment.checkAt": 1 }, { partialFilterExpression: { "shipment.state": "booked" } });
dropOldModel("Order", OrderSchema);

export default mongoose.models.Order || mongoose.model("Order", OrderSchema);
