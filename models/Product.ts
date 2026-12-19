import mongoose, { Schema, models, model } from 'mongoose'

const ProductImageSchema = new Schema(
  {
    data: { type: String, required: true },
    alt: { type: String, default: '' },
    mimeType: { type: String, default: 'image/jpeg' },
  },
  { _id: true },
)

const OptionSchema = new Schema(
  {
    name: { type: String, required: true },
    values: [{ type: String }],
  },
  { _id: false },
)

const VariantSchema = new Schema(
  {
    title: { type: String, default: 'Default' },
    sku: { type: String, default: '' },
    price: { type: Number, min: 0, default: 0 },
    compareAtPrice: { type: Number, min: 0, default: 0 },
    costPerItem: { type: Number, min: 0, default: 0 },
    inventoryQuantity: { type: Number, min: 0, default: 0 },
    quantity: { type: Number, min: 0, default: 0 },
    barcode: { type: String, default: '' },
    options: { type: Schema.Types.Mixed, default: {} },
  },
  { _id: true },
)

const SpecificationSchema = new Schema(
  {
    name: { type: String, default: '' },
    value: { type: String, default: '' },
  },
  { _id: false },
)

const ProductSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    tenantId: {
      type: Schema.Types.ObjectId,
      index: true,
      default: null,
    },

    categoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    description: {
      type: String,
      default: '',
      maxlength: 3000,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },

    currency: {
      type: String,
      enum: ['INR', 'USD', 'EUR', 'GBP'],
      default: 'INR',
    },

    sku: {
      type: String,
      default: '',
      trim: true,
    },

    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },

    vendor: { type: String, default: '' },
    productType: { type: String, default: '' },
    tags: [{ type: String }],

    inventoryQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },

    quantity: {
      type: Number,
      default: 0,
      min: 0,
    },

    trackInventory: {
      type: Boolean,
      default: true,
    },

    weight: {
      type: Number,
      default: 0,
      min: 0,
    },

    weightUnit: {
      type: String,
      enum: ['kg', 'g', 'lb', 'oz'],
      default: 'kg',
    },

    compareAtPrice: {
      type: Number,
      default: 0,
      min: 0,
    },

    costPerItem: {
      type: Number,
      default: 0,
      min: 0,
    },

    barcode: { type: String, default: '' },

    images: {
      type: [ProductImageSchema],
      default: [],
    },

    imageUrl: {
      type: String,
      default: '',
    },

    options: {
      type: [OptionSchema],
      default: [],
    },

    variants: {
      type: [VariantSchema],
      default: [],
    },

    specifications: {
      type: [SpecificationSchema],
      default: [],
    },

    seoTitle: { type: String, default: '' },
    seoDescription: { type: String, default: '' },

    handle: {
      type: String,
      default: '',
      trim: true,
    },
    // Meta catalogue retailer_id for products imported from Meta (AllChat-made products use their own _id)
    metaRetailerId: {
      type: String,
      default: '',
      index: true,
    },
  },
  {
    timestamps: true,
  },
)

ProductSchema.index({ userId: 1, name: 1 })
ProductSchema.index({ tenantId: 1, createdAt: -1 })

// Rebuild a cached model from before metaRetailerId was added (dev hot reload)
if (models.Product && !models.Product.schema.path('metaRetailerId')) {
  mongoose.deleteModel('Product')
}

export default models.Product || model('Product', ProductSchema)